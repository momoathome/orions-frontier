import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import { AppError } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { resolveGameExecutionContext } from '../../src/lib/game-execution-context.js';
import { combatMissions, stationGarrisons } from '../../src/lib/db/schema/combat-missions.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import {
  acceptRequest,
  applyToAlliance,
  createAlliance,
  getMyAlliance,
  removeAllianceMember,
} from '../../src/services/alliance/index.js';
import {
  getStationDefensePower,
  getUserCombatReport,
  recallGarrison,
  returnOrphanedGarrisons,
  startAttack,
  startSupport,
} from '../../src/services/combat/index.js';
import { destroyStation } from '../../src/services/combat/destruction.js';
import { handleSupportArrival } from '../../src/services/combat/support.js';
import { settleTripArrival } from '../../src/services/transport/trip-arrivals.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  setTestBuildingLevel,
} from '../helpers/fixtures.js';

const userIds: string[] = [];
const sectorIds: string[] = [];
const oldDate = new Date(Date.now() - 48 * 60 * 60 * 1_000);

before(async () => {
  await runMigrations();
  await initDb();
});

after(async () => {
  await deleteTestData({ userIds, sectorIds });
  await closeDb();
});

const rejects = (promise: Promise<unknown>, message: RegExp) =>
  assert.rejects(
    promise,
    (error: unknown) => error instanceof AppError && message.test(error.message)
  );

/** Founder and member in one alliance, an outsider; each with a station; the member has 5 Merlins. */
async function setup() {
  const [founder, member, outsider] = await Promise.all(
    [1, 2, 3].map(() => createTestUser({ createdAt: oldDate }))
  );
  userIds.push(founder!.id, member!.id, outsider!.id);
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const [host, home, enemy] = await Promise.all([
    createTestStation({ userId: founder!.id, sectorId: sector.id, name: 'Host' }),
    createTestStation({ userId: member!.id, sectorId: sector.id, name: 'Home', x: 2 }),
    createTestStation({ userId: outsider!.id, sectorId: sector.id, name: 'Enemy', x: 4 }),
  ]);
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId: home.id, spacecraftKey: 'merlin', amount: 5 });
  const tag = `S${Math.random().toString(36).slice(2, 6)}`;
  const alliance = (await createAlliance(founder!.id, { tag, name: `Alliance ${tag}` })).alliance!;
  await applyToAlliance(member!.id, alliance.id, '');
  const request = (await getMyAlliance(founder!.id)).requests.find((r) => r.userId === member!.id)!;
  await acceptRequest(founder!.id, request.id);
  return { founder: founder!, member: member!, outsider: outsider!, host, home, enemy, alliance };
}

const garrisonOf = async (ownerUserId: string) =>
  (
    await getDb()
      .select()
      .from(stationGarrisons)
      .where(eq(stationGarrisons.ownerUserId, ownerUserId))
  )[0];

async function settleTrip(id: string) {
  const [trip] = await getDb().select().from(spacecraftTrips).where(eq(spacecraftTrips.id, id));
  assert.equal((await settleTripArrival(trip!)).settled, true);
}

async function homeFleet(stationId: string) {
  const [row] = await getDb()
    .select()
    .from(stationSpacecrafts)
    .where(
      and(
        eq(stationSpacecrafts.stationId, stationId),
        eq(stationSpacecrafts.spacecraftKey, 'merlin')
      )
    );
  return row!;
}

test('a stationed garrison defends the ally; losses come off the owner fleet and both see the report', async () => {
  const { founder, member, outsider, host, home, enemy } = await setup();
  await rejects(
    startSupport({ userId: outsider.id, stationId: enemy.id, targetStationId: host.id, fleet: {} }),
    /positive integer/
  );
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId: enemy.id, spacecraftKey: 'merlin', amount: 30 });
  await setTestBuildingLevel(enemy.id, 'hangar', 10);
  await rejects(
    startSupport({
      userId: outsider.id,
      stationId: enemy.id,
      targetStationId: host.id,
      fleet: { merlin: 1 },
    }),
    /ally/
  );

  const homeShipsBefore = (await getStationDefensePower(home)).ships;
  await startSupport({
    userId: member.id,
    stationId: home.id,
    targetStationId: host.id,
    fleet: { merlin: 2 },
  });
  const outbound = (await garrisonOf(member.id))!;
  assert.equal(outbound.status, 'outbound');
  await settleTrip(outbound.tripId!);
  assert.equal((await garrisonOf(member.id))!.status, 'stationed');
  // The Defense tab counts the 2 Merlins (defense 8) for the host and no longer at home.
  const hostPower = await getStationDefensePower(host);
  assert.equal(hostPower.allies, 16);
  assert.equal(hostPower.total, hostPower.station + hostPower.ships + 16);
  assert.equal((await getStationDefensePower(home)).ships, homeShipsBefore - 16);

  const attack = await startAttack({
    userId: outsider.id,
    stationId: enemy.id,
    targetStationId: host.id,
    // Overwhelming, so the defenders lose every docked ship, garrison included.
    fleet: { merlin: 30 },
  });
  const [mission] = await getDb()
    .select()
    .from(combatMissions)
    .where(eq(combatMissions.id, attack.id));
  await settleTrip(mission!.outboundTripId);

  const report = await getUserCombatReport(founder.id, attack.id);
  const garrison = await garrisonOf(member.id);
  const left = garrison?.fleet['merlin'] ?? 0;
  const lost = report.defenderShipLosses?.['merlin'] ?? 0;
  assert.equal(report.winner, 'attacker');
  assert.equal(lost, 2, 'the garrison took part in the battle');
  assert.equal(left, 0);
  assert.equal(report.scouting?.dockedShips['merlin'], 2);
  // The 3 Merlins at home stay docked; the lock is exactly what is still stationed.
  const fleet = await homeFleet(home.id);
  assert.equal(fleet.amount - fleet.lockedAmount, 3);
  assert.equal(fleet.lockedAmount, left);
  // The supporter sees the battle through the alliance.
  assert.equal((await getUserCombatReport(member.id, attack.id)).id, attack.id);
});

test('leaving the alliance while flying out turns the fleet home without a fight', async () => {
  const { founder, member, host, home, alliance } = await setup();
  await startSupport({
    userId: member.id,
    stationId: home.id,
    targetStationId: host.id,
    fleet: { merlin: 2 },
  });
  const outbound = (await garrisonOf(member.id))!;
  await removeAllianceMember(founder.id, alliance.id, member.id);

  await settleTrip(outbound.tripId!);
  const returning = (await garrisonOf(member.id))!;
  assert.equal(returning.status, 'returning');
  assert.notEqual(returning.tripId, outbound.tripId);

  await settleTrip(returning.tripId!);
  assert.equal(await garrisonOf(member.id), undefined);
  const fleet = await homeFleet(home.id);
  assert.deepEqual([fleet.amount, fleet.lockedAmount], [5, 0]);
});

test('support recalled on its way out turns around and docks at home', async () => {
  const { founder, member, host, home } = await setup();
  await startSupport({
    userId: member.id,
    stationId: home.id,
    targetStationId: host.id,
    fleet: { merlin: 2 },
  });
  const outbound = (await garrisonOf(member.id))!;
  const [trip] = await getDb()
    .select()
    .from(spacecraftTrips)
    .where(eq(spacecraftTrips.id, outbound.tripId!));
  const half = new Date((trip!.departedAt.getTime() + trip!.arrivesAt.getTime()) / 2);
  const context = resolveGameExecutionContext(half);
  await rejects(recallGarrison(founder.id, outbound.id, context), /not found/);

  await recallGarrison(member.id, outbound.id, context);
  const returning = (await garrisonOf(member.id))!;
  assert.equal(returning.status, 'returning');
  const [back] = await getDb()
    .select()
    .from(spacecraftTrips)
    .where(eq(spacecraftTrips.id, returning.tripId!));
  assert.equal(
    back!.arrivesAt.getTime() - half.getTime(),
    half.getTime() - trip!.departedAt.getTime()
  );
  assert.equal((await settleTripArrival(trip!)).settled, false);
  await rejects(recallGarrison(member.id, outbound.id, context), /already on its way home/);

  await settleTrip(returning.tripId!);
  assert.equal(await garrisonOf(member.id), undefined);
  const fleet = await homeFleet(home.id);
  assert.deepEqual([fleet.amount, fleet.lockedAmount], [5, 0]);
});

test('a kicked owner gets the stationed fleet sent home once; only the owner may recall', async () => {
  const { founder, member, host, home, alliance } = await setup();
  await startSupport({
    userId: member.id,
    stationId: home.id,
    targetStationId: host.id,
    fleet: { merlin: 2 },
  });
  await settleTrip((await garrisonOf(member.id))!.tripId!);
  const stationed = (await garrisonOf(member.id))!;
  await rejects(recallGarrison(founder.id, stationed.id), /not found/);

  await removeAllianceMember(founder.id, alliance.id, member.id);
  const context = resolveGameExecutionContext();
  const first = await returnOrphanedGarrisons(context);
  assert.ok(first >= 1);
  const returning = (await garrisonOf(member.id))!;
  assert.equal(returning.status, 'returning');
  await returnOrphanedGarrisons(context);
  assert.equal((await garrisonOf(member.id))!.tripId, returning.tripId, 'second sweep is a no-op');
  await rejects(recallGarrison(member.id, stationed.id), /already on its way home/);
});

test('when the home station falls, a stationed garrison moves its home to the nearest refuge', async () => {
  const { member, host, home } = await setup();
  const refuge = await createTestStation({
    userId: member.id,
    sectorId: home.sectorId,
    name: 'Refuge',
    x: 3,
  });
  await startSupport({
    userId: member.id,
    stationId: home.id,
    targetStationId: host.id,
    fleet: { merlin: 2 },
  });
  await settleTrip((await garrisonOf(member.id))!.tripId!);

  await getDb().transaction((tx) =>
    destroyStation(tx, { id: home.id, userId: member.id }, resolveGameExecutionContext())
  );
  const garrison = (await garrisonOf(member.id))!;
  assert.equal(garrison.homeStationId, refuge.id);
  assert.equal(garrison.status, 'stationed');
  const fleet = await homeFleet(refuge.id);
  assert.deepEqual([fleet.amount, fleet.lockedAmount], [2, 2]);
});

/** A player without an alliance: 5 Merlins at Home, an empty Colony next door. */
async function setupOwn() {
  const user = await createTestUser({ createdAt: oldDate });
  userIds.push(user.id);
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const home = await createTestStation({ userId: user.id, sectorId: sector.id, name: 'Home' });
  const colony = await createTestStation({
    userId: user.id,
    sectorId: sector.id,
    name: 'Colony',
    x: 2,
  });
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId: home.id, spacecraftKey: 'merlin', amount: 5 });
  const send = (targetStationId: string) =>
    startSupport({ userId: user.id, stationId: home.id, targetStationId, fleet: { merlin: 2 } });
  return { user, home, colony, send };
}

const arrivalOf = async (tripId: string) => {
  const [trip] = await getDb().select().from(spacecraftTrips).where(eq(spacecraftTrips.id, tripId));
  return getDb().transaction((tx) =>
    handleSupportArrival(tx, trip!, resolveGameExecutionContext())
  );
};

test('a fleet defends another own station without an alliance until recalled', async () => {
  const { user, home, colony, send } = await setupOwn();
  await rejects(send(home.id), /another station/);
  await send(colony.id);
  assert.deepEqual(
    await arrivalOf((await garrisonOf(user.id))!.tripId!),
    [],
    'own stations do not count as defended allies'
  );
  const stationed = (await garrisonOf(user.id))!;
  assert.equal(stationed.status, 'stationed');
  assert.equal((await getStationDefensePower(colony)).allies, 16);

  await returnOrphanedGarrisons(resolveGameExecutionContext());
  assert.equal((await garrisonOf(user.id))!.status, 'stationed', 'the sweep leaves it in place');

  await recallGarrison(user.id, stationed.id);
  await settleTrip((await garrisonOf(user.id))!.tripId!);
  assert.equal(await garrisonOf(user.id), undefined);
  const fleet = await homeFleet(home.id);
  assert.deepEqual([fleet.amount, fleet.lockedAmount], [5, 0]);
});

test('when the home station falls, its fleet docks at the own station it defends', async () => {
  const { user, home, colony, send } = await setupOwn();
  await send(colony.id);
  await settleTrip((await garrisonOf(user.id))!.tripId!);
  await getDb().transaction((tx) =>
    destroyStation(tx, { id: home.id, userId: user.id }, resolveGameExecutionContext())
  );
  assert.equal(await garrisonOf(user.id), undefined);
  const fleet = await homeFleet(colony.id);
  assert.deepEqual([fleet.amount, fleet.lockedAmount], [2, 0]);
});

test('when the defended own station falls, the stationed fleet flies home', async () => {
  const { user, home, colony, send } = await setupOwn();
  await send(colony.id);
  await settleTrip((await garrisonOf(user.id))!.tripId!);
  await getDb().transaction((tx) =>
    destroyStation(tx, { id: colony.id, userId: user.id }, resolveGameExecutionContext())
  );
  await returnOrphanedGarrisons(resolveGameExecutionContext());
  const returning = (await garrisonOf(user.id))!;
  assert.equal(returning.status, 'returning');
  await settleTrip(returning.tripId!);
  const fleet = await homeFleet(home.id);
  assert.deepEqual([fleet.amount, fleet.lockedAmount], [5, 0]);
});
