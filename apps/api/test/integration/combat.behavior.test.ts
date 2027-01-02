import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { and, eq, inArray } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { combatMissions } from '../../src/lib/db/schema/combat-missions.js';
import { asteroids, asteroidVeins } from '../../src/lib/db/schema/asteroids.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { stationResources } from '../../src/lib/db/schema/station-resources.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import {
  getUserCombatReport,
  getUserCombatReports,
  recallAttack,
  startAttack,
} from '../../src/services/combat/combat.js';
import { getStationCrew } from '../../src/services/station/spacecraft.js';
import { createAsteroidAssignment } from '../../src/services/mining/assignment.js';
import { resolveGameExecutionContext } from '../../src/lib/game-execution-context.js';
import { resolveCombatMissionByTrip } from '../../src/services/combat/repositories/combat-missions.js';
import { settleTripArrival } from '../../src/services/transport/trip-arrivals.js';
import { entriesOf, type CombatReport, type ResearchLevels } from '@orions-frontier/shared';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  grantResearch,
  setTestResources,
} from '../helpers/fixtures.js';

let attackerUserId = '';
let defenderUserId = '';
let attackerStationId = '';
let defenderStationId = '';
let sectorId = '';

before(async () => {
  await runMigrations();
  await initDb();
});

beforeEach(async () => {
  const oldDate = new Date(Date.now() - 48 * 60 * 60 * 1_000);
  const [attacker, defender, sector] = await Promise.all([
    createTestUser({ createdAt: oldDate }),
    createTestUser({ createdAt: oldDate }),
    createTestSector(),
  ]);
  attackerUserId = attacker.id;
  defenderUserId = defender.id;
  sectorId = sector.id;

  const [attackerStation, defenderStation] = await Promise.all([
    createTestStation({ userId: attacker.id, sectorId: sector.id, name: 'Attacker' }),
    createTestStation({ userId: defender.id, sectorId: sector.id, name: 'Defender', x: 1 }),
  ]);
  attackerStationId = attackerStation.id;
  defenderStationId = defenderStation.id;

  await getDb().insert(stationSpacecrafts).values({
    stationId: attackerStationId,
    spacecraftKey: 'merlin',
    amount: 3,
  });
  await getDb()
    .update(stationSpacecrafts)
    .set({ amount: 3 })
    .where(
      and(
        eq(stationSpacecrafts.stationId, defenderStationId),
        eq(stationSpacecrafts.spacecraftKey, 'mole')
      )
    );
  // Above the warehouse's protected 300: 120 Carbon and 420 Hydrogenium are up for plunder.
  await setTestResources(defenderStationId, { carbon: 700, hydrogenium: 1_700 });
});

afterEach(async () => {
  await deleteTestData({ userIds: [attackerUserId, defenderUserId], sectorIds: [sectorId] });
});

after(closeDb);

test('combat resolves attacker and defender losses', async () => {
  assert.deepEqual(await getStationCrew(attackerStationId), {
    dock: { capacity: 22, used: 2 },
    hangar: { capacity: 20, used: 3 },
  });
  assert.equal((await getStationCrew(defenderStationId)).dock.used, 6);

  const report = await resolveAttack();

  assert.equal(report.status, 'resolved');
  assert.equal(report.winner, 'attacker');
  // 45 attack against 9 defense: (9/45)^1.5 of 3 Merlins rounds down to none.
  assert.equal(report.attackerLosses, 0);
  assert.equal(report.defenderLosses, 3);
  // The surviving Merlins report the docked ships they met.
  assert.deepEqual(report.scouting, {
    stationDefense: 0,
    dockedShips: { mole: 3 },
    shipDefense: { mole: 9 },
  });
  assert.deepEqual(report.attackerShipAttack, { merlin: 45 });
  assert.deepEqual(report.attackerShipLosses, {});
  assert.deepEqual(report.defenderShipLosses, { mole: 3 });
  assert.equal(report.defender.stationName, 'Defender');
  // After the battle the defender learns where the wave came from.
  const seen = await getUserCombatReport(defenderUserId, report.id);
  assert.equal(seen.attacker?.stationName, 'Attacker');
  await assert.rejects(getUserCombatReport(randomUUID(), report.id), /not found/);

  const [attackerFleet, defenderFleet] = await Promise.all([
    getFleet(attackerStationId, 'merlin'),
    getFleet(defenderStationId, 'mole'),
  ]);
  assert.deepEqual(attackerFleet, { amount: 3, lockedAmount: 0 });
  assert.deepEqual(defenderFleet, { amount: 0, lockedAmount: 0 });
  assert.deepEqual(await getStationCrew(attackerStationId), {
    dock: { capacity: 22, used: 2 },
    hangar: { capacity: 20, used: 3 },
  });
  assert.equal((await getStationCrew(defenderStationId)).dock.used, 0);
});

test('combat and salvage returns discard cargo above warehouse capacity', async () => {
  await setTestResources(attackerStationId, { carbon: 4_990 });
  await resolveAttack();
  assert.equal(await getCarbon(attackerStationId), 5_000);

  const debris = await findDebris();
  await getDb().insert(stationSpacecrafts).values({
    stationId: attackerStationId,
    spacecraftKey: 'collector',
    amount: 1,
  });
  await setTestResources(attackerStationId, { carbon: 4_990 });
  await salvageUntilEmpty(debris.id);
  assert.equal(await getCarbon(attackerStationId), 5_000);
});

test('station defense score can repel an attack without defending spacecraft', async () => {
  await getDb()
    .update(stationSpacecrafts)
    .set({ amount: 0 })
    .where(
      and(
        eq(stationSpacecrafts.stationId, defenderStationId),
        eq(stationSpacecrafts.spacecraftKey, 'mole')
      )
    );
  await getDb()
    .update(stationBuildings)
    .set({ level: 4 })
    .where(
      and(
        eq(stationBuildings.stationId, defenderStationId),
        eq(stationBuildings.buildingKey, 'guardian_cannon')
      )
    );

  const started = await startAttack({
    userId: attackerUserId,
    stationId: attackerStationId,
    targetStationId: defenderStationId,
    fleet: { merlin: 3 },
  });
  const [mission] = await getDb()
    .select()
    .from(combatMissions)
    .where(eq(combatMissions.id, started.id));
  const [outbound] = await getDb()
    .select()
    .from(spacecraftTrips)
    .where(eq(spacecraftTrips.id, mission!.outboundTripId));
  assert.equal((await settleTripArrival(outbound!)).settled, true);

  const report = (await getUserCombatReports(attackerUserId)).find(
    (combatReport) => combatReport.id === started.id
  );
  assert.equal(report?.status, 'resolved');
  assert.equal(report.winner, 'defender');
  assert.equal(report.attackerLosses, 3);
  assert.equal(report.defenderLosses, 0);
  assert.equal(report.scouting, null, 'a wiped-out wave reports nothing');
  assert.equal(report.defenderShipLosses, null);
  assert.deepEqual(report.attackerShipLosses, { merlin: 3 });
  // The defender still sees what it fought with.
  const defended = await getUserCombatReport(defenderUserId, started.id);
  assert.equal(defended.scouting?.stationDefense, 74);
  assert.deepEqual(await getFleet(attackerStationId, 'merlin'), { amount: 0, lockedAmount: 0 });
});

test('a resolved attack transfers bounded loot and creates debris', async () => {
  const attackerCarbonBefore = await getCarbon(attackerStationId);
  const defenderCarbonBefore = await getCarbon(defenderStationId);

  const report = await resolveAttack();

  // 300 cargo for 120 Carbon and 420 Hydrogenium, split in proportion.
  assert.deepEqual(report.loot, { carbon: 66, hydrogenium: 234 });
  assert.equal(await getCarbon(attackerStationId), attackerCarbonBefore + 66);
  assert.equal(await getCarbon(defenderStationId), defenderCarbonBefore - 66);
  const debris = await findDebris();
  assert.equal(debris.size, 'small');
  assert.deepEqual(debris.resources, { carbon: 72, titanium: 54, hydrogenium: 45 });
});

test('salvagers mine debris out like miners and combat keeps station ownership', async () => {
  const attackerCarbonBefore = await getCarbon(attackerStationId);
  await resolveAttack();
  const debris = await findDebris();

  await getDb().insert(stationSpacecrafts).values({
    stationId: attackerStationId,
    spacecraftKey: 'collector',
    amount: 1,
  });
  await salvageUntilEmpty(debris.id);

  assert.equal(await getCarbon(attackerStationId), attackerCarbonBefore + 66 + 72);
  assert.equal(
    (await getDb().select().from(asteroids).where(eq(asteroids.id, debris.id))).length,
    0
  );
  assert.deepEqual(await getFleet(attackerStationId, 'collector'), {
    amount: 1,
    lockedAmount: 0,
  });

  // Combat does not change station ownership
  const [defenderStation] = await getDb()
    .select({ userId: stations.userId })
    .from(stations)
    .where(eq(stations.id, defenderStationId));
  assert.equal(defenderStation?.userId, defenderUserId);
});

// 3 Merlins (attack 15, cargo 100) against Moles (defense 3) and defense upgrades.
const researchCases: {
  name: string;
  attacker?: ResearchLevels;
  defender?: ResearchLevels;
  moles?: number;
  armorPlating?: number;
  expected: Partial<CombatReport>;
}[] = [
  {
    // 45 against 60: the wave falls and takes (45/60)^1.5 of 20 Moles with it.
    name: 'without research 45 attack loses to 20 Moles and destroys 12',
    moles: 20,
    expected: { winner: 'defender', attackerLosses: 3, defenderLosses: 12 },
  },
  {
    name: 'Weapons raises the attack',
    attacker: { weapons: 2 },
    moles: 20,
    expected: { defenderLosses: 17 },
  },
  {
    name: 'Armor protects defending ships',
    defender: { armor: 2 },
    moles: 20,
    expected: { defenderLosses: 9 },
  },
  {
    name: 'Armor does not protect attacking ships',
    attacker: { armor: 2 },
    moles: 0,
    armorPlating: 3,
    expected: { attackerLosses: 1 },
  },
  {
    name: 'Cargo Compression carries more loot',
    attacker: { cargo_compression: 2 },
    expected: { loot: { carbon: 80, hydrogenium: 280 } },
  },
  {
    // 24 against 45: (24/45)^1.5 of 3 Merlins.
    name: 'without research Armor Plating 3 destroys one Merlin',
    moles: 0,
    armorPlating: 3,
    expected: { attackerLosses: 1 },
  },
  {
    // 24 × 1.6 = 38.4 against 45: (38.4/45)^1.5 of 3 Merlins.
    name: 'Shields raise the station defense',
    defender: { shields: 3 },
    moles: 0,
    armorPlating: 3,
    expected: { attackerLosses: 2 },
  },
];

for (const { name, attacker, defender, moles, armorPlating, expected } of researchCases) {
  test(`combat research: ${name}`, async () => {
    await grantResearch(attackerUserId, attacker ?? {});
    await grantResearch(defenderUserId, defender ?? {});
    if (moles !== undefined) {
      await getDb()
        .update(stationSpacecrafts)
        .set({ amount: moles })
        .where(
          and(
            eq(stationSpacecrafts.stationId, defenderStationId),
            eq(stationSpacecrafts.spacecraftKey, 'mole')
          )
        );
    }
    if (armorPlating !== undefined) {
      await getDb()
        .update(stationBuildings)
        .set({ level: armorPlating })
        .where(
          and(
            eq(stationBuildings.stationId, defenderStationId),
            eq(stationBuildings.buildingKey, 'armor_plating')
          )
        );
    }

    const resolved = await report((await arriveWithAttack()).id);
    for (const [key, value] of entriesOf(expected)) {
      assert.deepEqual(resolved[key], value, key);
    }
  });
}

test('Signature Analysis reveals an incoming fleet and its origin before it arrives', async () => {
  const started = await startAttack({
    userId: attackerUserId,
    stationId: attackerStationId,
    targetStationId: defenderStationId,
    fleet: { merlin: 3 },
  });
  const incoming = async () =>
    (await getUserCombatReports(defenderUserId)).find(
      (combatReport) => combatReport.id === started.id
    );

  const blind = await incoming();
  assert.ok(blind);
  assert.equal(blind.attackerFleet, null);
  assert.equal(blind.attacker, null);
  await grantResearch(defenderUserId, { signature_analysis: 1 });
  const analysed = await incoming();
  assert.ok(analysed);
  assert.deepEqual(analysed.attackerFleet, { merlin: 3 });
  assert.ok(analysed.attacker, 'origin is revealed for the map path');
});

test('an attack cancelled without a battle keeps its fleet hidden from the defender', async () => {
  const started = await startAttack({
    userId: attackerUserId,
    stationId: attackerStationId,
    targetStationId: defenderStationId,
    fleet: { merlin: 3 },
  });
  const [mission] = await getDb()
    .select()
    .from(combatMissions)
    .where(eq(combatMissions.id, started.id));
  // Destroying the attacker's home mid-flight resolves the mission without a battle.
  await getDb().transaction((tx) =>
    resolveCombatMissionByTrip(tx, 'outbound', mission!.outboundTripId, new Date())
  );
  const report = async (userId: string) =>
    (await getUserCombatReports(userId)).find((combatReport) => combatReport.id === started.id);

  const seen = await report(defenderUserId);
  assert.ok(seen);
  assert.equal(seen.attackerFleet, null);
  assert.equal(seen.attackerAmount, null);
  assert.deepEqual((await report(attackerUserId))?.attackerFleet, { merlin: 3 });
});

/** Launches the three Merlins at a time and returns the mission and its outbound trip. */
async function launchAt(now: Date) {
  const { id } = await startAttack({
    userId: attackerUserId,
    stationId: attackerStationId,
    targetStationId: defenderStationId,
    fleet: { merlin: 3 },
    now,
  });
  return { id, trip: await outboundTrip(id) };
}
const missionRow = async (id: string) =>
  (await getDb().select().from(combatMissions).where(eq(combatMissions.id, id)))[0]!;
const tripRow = async (id: string) =>
  (await getDb().select().from(spacecraftTrips).where(eq(spacecraftTrips.id, id)))[0]!;
const outboundTrip = async (id: string) => tripRow((await missionRow(id)).outboundTripId);
const merlins = async () =>
  (
    await getDb()
      .select()
      .from(stationSpacecrafts)
      .where(
        and(
          eq(stationSpacecrafts.stationId, attackerStationId),
          eq(stationSpacecrafts.spacecraftKey, 'merlin')
        )
      )
  )[0]!;

test('a recalled attack flies home for as long as it was out, without a battle', async () => {
  const start = new Date();
  const { id, trip } = await launchAt(start);
  const half = new Date((start.getTime() + trip.arrivesAt.getTime()) / 2);
  await assert.rejects(
    recallAttack(defenderUserId, id, resolveGameExecutionContext(half)),
    /not found/
  );

  const report = await recallAttack(attackerUserId, id, resolveGameExecutionContext(half));
  assert.equal(report.status, 'returning');
  assert.equal(report.winner, null);
  const back = await tripRow(report.returnTripId!);
  assert.equal(back.arrivesAt.getTime() - half.getTime(), half.getTime() - start.getTime());
  assert.ok(Math.abs(back.fromX - (trip.fromX + trip.toX) / 2) < 0.01, 'turns where it is');
  assert.equal((await settleTripArrival(trip)).settled, false, 'the attack never lands');
  await assert.rejects(
    recallAttack(attackerUserId, id, resolveGameExecutionContext(half)),
    /no longer/
  );
  const seen = await getUserCombatReport(defenderUserId, id);
  assert.equal(seen.attackerFleet, null, 'the defender learns nothing about the fleet');

  assert.equal((await merlins()).lockedAmount, 3);
  const landed = await settleTripArrival(back);
  assert.deepEqual(landed.events, [], 'no loot to report');
  const fleet = await merlins();
  assert.deepEqual([fleet.amount, fleet.lockedAmount], [3, 0]);
  assert.equal((await missionRow(id)).status, 'resolved');
});

test('an attack that is due cannot be recalled, even before its battle is settled', async () => {
  const { id, trip } = await launchAt(new Date());
  await assert.rejects(
    recallAttack(attackerUserId, id, resolveGameExecutionContext(trip.arrivesAt)),
    /no longer/
  );
  assert.equal((await settleTripArrival(trip)).settled, true);
});

test('a recall racing the arrival either fights or turns back, never both', async () => {
  const { id, trip } = await launchAt(new Date());
  const before = new Date(trip.arrivesAt.getTime() - 1);
  const [recall, arrival] = await Promise.allSettled([
    recallAttack(attackerUserId, id, resolveGameExecutionContext(before)),
    settleTripArrival(trip),
  ]);
  if (arrival.status === 'rejected') throw arrival.reason;
  const fought = arrival.value.settled;
  assert.equal(recall.status === 'fulfilled', !fought);
  assert.equal((await missionRow(id)).winner !== null, fought);
});

test('Fleet Coordination raises the crew capacity of Dock and Hangar', async () => {
  await grantResearch(defenderUserId, { fleet_coordination: 2 });
  assert.deepEqual(await getStationCrew(defenderStationId), {
    dock: { capacity: 24, used: 6 },
    hangar: { capacity: 22, used: 0 },
  });
});

test('attack on a young protected account is rejected', async () => {
  const young = await createTestUser();
  const youngStation = await createTestStation({
    userId: young.id,
    sectorId,
    name: 'Young',
    x: 2,
  });
  await getDb()
    .update(stationSpacecrafts)
    .set({ amount: 3 })
    .where(
      and(
        eq(stationSpacecrafts.stationId, youngStation.id),
        eq(stationSpacecrafts.spacecraftKey, 'mole')
      )
    );

  const now = new Date(young.createdAt.getTime() + 1_000);
  await assert.rejects(
    startAttack({
      userId: attackerUserId,
      stationId: attackerStationId,
      targetStationId: youngStation.id,
      fleet: { merlin: 1 },
      now,
    }),
    /protected from attacks/
  );

  await deleteTestData({ userIds: [young.id] });
});

test('attack on an account older than 24 hours is allowed', async () => {
  const oldUser = await createTestUser({
    createdAt: new Date(Date.now() - 25 * 60 * 60 * 1_000),
  });
  const oldStation = await createTestStation({
    userId: oldUser.id,
    sectorId,
    name: 'Old',
    x: 2,
  });
  await getDb()
    .update(stationSpacecrafts)
    .set({ amount: 3 })
    .where(
      and(
        eq(stationSpacecrafts.stationId, oldStation.id),
        eq(stationSpacecrafts.spacecraftKey, 'mole')
      )
    );

  const now = new Date(oldUser.createdAt.getTime() + 25 * 60 * 60 * 1_000 + 1_000);
  const started = await startAttack({
    userId: attackerUserId,
    stationId: attackerStationId,
    targetStationId: oldStation.id,
    fleet: { merlin: 3 },
    now,
  });
  assert.equal(started.winner, null); // still traveling

  // Resolve the combat
  const [mission] = await getDb()
    .select()
    .from(combatMissions)
    .where(eq(combatMissions.id, started.id));
  const [outbound] = await getDb()
    .select()
    .from(spacecraftTrips)
    .where(eq(spacecraftTrips.id, mission!.outboundTripId));
  assert.equal((await settleTripArrival(outbound!)).settled, true);

  const report = (await getUserCombatReports(attackerUserId)).find((r) => r.id === started.id);
  assert.equal(report?.winner, 'attacker');

  await deleteTestData({ userIds: [oldUser.id] });
});

test('attack protection is broken after the first own attack', async () => {
  // Create a young defender and an old defender
  const youngDefender = await createTestUser();
  const youngStation = await createTestStation({
    userId: youngDefender.id,
    sectorId,
    name: 'YoungDef',
    x: 2,
  });
  // Give youngDefender a mole and a fighter
  await getDb()
    .update(stationSpacecrafts)
    .set({ amount: 3 })
    .where(
      and(
        eq(stationSpacecrafts.stationId, youngStation.id),
        eq(stationSpacecrafts.spacecraftKey, 'mole')
      )
    );
  // Station only has 'mole' from seeding; add 'javelin' as fighter
  await getDb().insert(stationSpacecrafts).values({
    stationId: youngStation.id,
    spacecraftKey: 'javelin',
    amount: 2,
  });

  const oldDefender = await createTestUser({
    createdAt: new Date(Date.now() - 25 * 60 * 60 * 1_000),
  });
  const oldStation = await createTestStation({
    userId: oldDefender.id,
    sectorId,
    name: 'OldDef',
    x: 3,
  });
  await getDb()
    .update(stationSpacecrafts)
    .set({ amount: 3 })
    .where(
      and(
        eq(stationSpacecrafts.stationId, oldStation.id),
        eq(stationSpacecrafts.spacecraftKey, 'mole')
      )
    );

  // Before youngDefender's first attack, they should be protected
  const now = new Date(youngDefender.createdAt.getTime() + 1_000);
  await assert.rejects(
    startAttack({
      userId: attackerUserId,
      stationId: attackerStationId,
      targetStationId: youngStation.id,
      fleet: { merlin: 1 },
      now,
    }),
    /protected from attacks/
  );

  // Young defender launches their first attack (against the old station)
  await startAttack({
    userId: youngDefender.id,
    stationId: youngStation.id,
    targetStationId: oldStation.id,
    fleet: { javelin: 1 },
    now,
  });

  // After youngDefender's first attack, protection is broken → now attackable
  await startAttack({
    userId: attackerUserId,
    stationId: attackerStationId,
    targetStationId: youngStation.id,
    fleet: { merlin: 1 },
    now,
  });

  await deleteTestData({ userIds: [youngDefender.id, oldDefender.id] });
});

/** Sends the three Merlins and lets them arrive; the fight resolves on arrival. */
async function arriveWithAttack() {
  const started = await startAttack({
    userId: attackerUserId,
    stationId: attackerStationId,
    targetStationId: defenderStationId,
    fleet: { merlin: 3 },
  });
  const [mission] = await getDb()
    .select()
    .from(combatMissions)
    .where(eq(combatMissions.id, started.id));
  const [outbound] = await getDb()
    .select()
    .from(spacecraftTrips)
    .where(eq(spacecraftTrips.id, mission!.outboundTripId));
  assert.equal((await settleTripArrival(outbound!)).settled, true);
  return started;
}

async function report(id: string) {
  return (await getUserCombatReports(attackerUserId)).find(
    (combatReport) => combatReport.id === id
  )!;
}

async function resolveAttack() {
  const started = await arriveWithAttack();

  const [returning] = await getDb()
    .select()
    .from(combatMissions)
    .where(eq(combatMissions.id, started.id));
  const [returnTrip] = await getDb()
    .select()
    .from(spacecraftTrips)
    .where(eq(spacecraftTrips.id, returning!.returnTripId!));
  assert.equal((await settleTripArrival(returnTrip!)).settled, true);

  return report(started.id);
}

/** The debris asteroid the fight left, with its veins summed per resource. */
async function findDebris() {
  const [debris] = await getDb()
    .select()
    .from(asteroids)
    .where(and(eq(asteroids.sectorId, sectorId), eq(asteroids.kind, 'debris')));
  assert.ok(debris);
  const veins = await getDb()
    .select()
    .from(asteroidVeins)
    .where(eq(asteroidVeins.asteroidId, debris.id));
  return {
    ...debris,
    resources: Object.fromEntries(veins.map((vein) => [vein.resourceKey, vein.remainingAmount])),
  };
}

/** One collector on the mining path, settling its trips until the debris is gone. */
async function salvageUntilEmpty(asteroidId: string): Promise<void> {
  const { id } = await createAsteroidAssignment({
    userId: attackerUserId,
    stationId: attackerStationId,
    asteroidId,
    spacecraftKey: 'collector',
    assignedAmount: 1,
  });
  for (let leg = 0; leg < 20; leg += 1) {
    const [trip] = await getDb()
      .select()
      .from(spacecraftTrips)
      .where(
        and(
          eq(spacecraftTrips.assignmentId, id),
          inArray(spacecraftTrips.purpose, ['mine', 'mining_return']),
          eq(spacecraftTrips.status, 'traveling')
        )
      );
    if (!trip) return;
    assert.equal((await settleTripArrival(trip)).settled, true);
  }
  assert.fail('the salvager never emptied the debris');
}

async function getCarbon(stationId: string): Promise<number> {
  const [resource] = await getDb()
    .select({ amount: stationResources.amount })
    .from(stationResources)
    .where(
      and(eq(stationResources.stationId, stationId), eq(stationResources.resourceKey, 'carbon'))
    );
  return resource!.amount;
}

async function getFleet(stationId: string, spacecraftKey: string) {
  const [fleet] = await getDb()
    .select({ amount: stationSpacecrafts.amount, lockedAmount: stationSpacecrafts.lockedAmount })
    .from(stationSpacecrafts)
    .where(
      and(
        eq(stationSpacecrafts.stationId, stationId),
        eq(stationSpacecrafts.spacecraftKey, spacecraftKey)
      )
    );
  return fleet;
}
