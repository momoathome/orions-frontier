import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { VOYAGER_DRONE } from '@orions-frontier/game-config';
import type { AdminFlightAction, AdminPlayerAccount } from '@orions-frontier/shared';
import { and, eq } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import {
  asteroidAssignments,
  asteroids,
  asteroidVeins,
} from '../../src/lib/db/schema/asteroids.js';
import { combatMissions, stationGarrisons } from '../../src/lib/db/schema/combat-missions.js';
import { logbookEntries } from '../../src/lib/db/schema/logbook-entries.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationResources } from '../../src/lib/db/schema/station-resources.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import { transportRoutes } from '../../src/lib/db/schema/transport-routes.js';
import { worldMissions } from '../../src/lib/db/schema/world-missions.js';
import { applyFlightAction } from '../../src/services/admin/flight-actions.js';
import { startSupport } from '../../src/services/combat/index.js';
import { createAsteroidAssignment } from '../../src/services/mining/index.js';
import { createTransportRoute } from '../../src/services/transport/index.js';
import { settleTripArrival } from '../../src/services/transport/trip-arrivals.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  setTestResources,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

let app: Awaited<ReturnType<typeof buildTestApp>>;
let adminId = '';
let sectorId = '';
const userIds: string[] = [];
const sectorIds: string[] = [];

const addUser = async (role: 'player' | 'admin' = 'player') => {
  const user = await createTestUser({ role });
  userIds.push(user.id);
  return user.id;
};
before(async () => {
  await runMigrations();
  await initDb();
  app = await buildTestApp();
  await app.ready();
  adminId = await addUser('admin');
  const sector = await createTestSector();
  sectorId = sector.id;
  sectorIds.push(sectorId);
});
after(async () => {
  await deleteTestData({ userIds, sectorIds });
  await app.close();
  await closeDb();
});

let place = 0;
const settle = async (userId: string, ships: Record<string, number> = {}) => {
  place += 1;
  const station = await createTestStation({
    userId,
    sectorId,
    name: `Station ${place}`,
    x: place * 500,
    y: 0,
  });
  await setTestResources(station.id, 0);
  for (const [spacecraftKey, amount] of Object.entries(ships)) {
    await getDb()
      .insert(stationSpacecrafts)
      .values({ stationId: station.id, spacecraftKey, amount })
      .onConflictDoUpdate({
        target: [stationSpacecrafts.stationId, stationSpacecrafts.spacecraftKey],
        set: { amount, lockedAmount: 0 },
      });
  }
  return station;
};
/** Ships of the type and how many of them are not docked. */
const fleetOf = async (stationId: string, key: string) => {
  const [row] = await getDb()
    .select()
    .from(stationSpacecrafts)
    .where(
      and(eq(stationSpacecrafts.stationId, stationId), eq(stationSpacecrafts.spacecraftKey, key))
    );
  return [row?.amount, row?.lockedAmount];
};
const stockOf = async (stationId: string) =>
  Object.fromEntries(
    (await getDb().select().from(stationResources).where(eq(stationResources.stationId, stationId)))
      .filter((row) => row.amount > 0)
      .map((row) => [row.resourceKey, row.amount])
  );
const travelingOf = async (stationId: string) =>
  (
    await getDb()
      .select({ trip: spacecraftTrips })
      .from(spacecraftTrips)
      .innerJoin(stationSpacecrafts, eq(stationSpacecrafts.id, spacecraftTrips.stationSpacecraftId))
      .where(
        and(eq(stationSpacecrafts.stationId, stationId), eq(spacecraftTrips.status, 'traveling'))
      )
  ).map((row) => row.trip);
const fail = (id: string) =>
  getDb()
    .update(spacecraftTrips)
    .set({ settleFailures: 12, retryAt: new Date(Date.now() + 3_600_000) })
    .where(eq(spacecraftTrips.id, id));
const act = async (id: string, action: AdminFlightAction) =>
  (
    await app.inject({
      method: 'POST',
      url: `/api/admin/world/flights/${id}/actions`,
      headers: authHeaders(app, adminId),
      payload: { action },
    })
  ).statusCode;
const logOf = async (userId: string) => {
  const response = await app.inject({
    url: `/api/admin/players/${userId}/account`,
    headers: authHeaders(app, adminId),
  });
  return response
    .json<AdminPlayerAccount>()
    .actions.map((entry) => [entry.action, entry.flight, entry.station]);
};
const toldTo = async (userId: string) =>
  (await getDb().select().from(logbookEntries).where(eq(logbookEntries.userId, userId)))
    .filter((entry) => entry.type === 'flight_ended_by_operator')
    .map((entry) => entry.summary);

/** A miner on its way home with the 9 Carbon of a now empty asteroid. */
async function minerWithLoad(userId: string) {
  const station = await settle(userId, { mole: 1 });
  const [asteroid] = await getDb()
    .insert(asteroids)
    .values({ x: station.x, y: 300, chunkX: 0, chunkY: 0, size: 'small', sectorId })
    .returning();
  await getDb().insert(asteroidVeins).values({
    asteroidId: asteroid!.id,
    veinType: 'primary',
    resourceKey: 'carbon',
    remainingAmount: 9,
    initialAmount: 9,
  });
  await createAsteroidAssignment({
    userId,
    asteroidId: asteroid!.id,
    stationId: station.id,
    spacecraftKey: 'mole',
    assignedAmount: 1,
  });
  await settleTripArrival((await travelingOf(station.id))[0]!);
  const [back] = await travelingOf(station.id);
  assert.equal(back?.purpose, 'mining_return');
  await fail(back.id);
  return { station, asteroidId: asteroid!.id, back };
}

test('a stuck miner docks with its load once, and its job ends', async () => {
  const userId = await addUser();
  const { station, asteroidId, back } = await minerWithLoad(userId);
  assert.equal(await act(back.id, 'flight_home'), 204);
  assert.deepEqual(await fleetOf(station.id, 'mole'), [1, 0]);
  assert.deepEqual(await stockOf(station.id), { carbon: 9 });
  assert.deepEqual(await travelingOf(station.id), []);
  const db = getDb();
  assert.deepEqual(
    await db
      .select()
      .from(asteroidAssignments)
      .where(eq(asteroidAssignments.stationId, station.id)),
    []
  );
  assert.deepEqual(await db.select().from(asteroids).where(eq(asteroids.id, asteroidId)), []);
  assert.deepEqual(await logOf(userId), [['flight_home', 'mining', station.name]]);
  assert.deepEqual(await toldTo(userId), [
    `The operator ended a stuck mining flight; its ships are at ${station.name} with 9 Carbon`,
  ]);

  // Neither a second click nor a tick that read the trip before brings the load again.
  assert.equal(await act(back.id, 'flight_home'), 404);
  assert.deepEqual(await settleTripArrival(back), { settled: false, events: [] });
  assert.deepEqual(await stockOf(station.id), { carbon: 9 });
});

test('a landing and a repair at the same moment bring ships and load once', async () => {
  for (let round = 0; round < 6; round += 1) {
    const { station, back } = await minerWithLoad(await addUser());
    await Promise.allSettled([
      settleTripArrival(back),
      applyFlightAction(adminId, back.id, 'flight_home'),
    ]);
    assert.deepEqual(await fleetOf(station.id, 'mole'), [1, 0]);
    assert.deepEqual(await stockOf(station.id), { carbon: 9 });
  }
});

test('a stuck attack is called off with its whole fleet, and the target is unharmed', async () => {
  const [home, target] = [
    await settle(await addUser(), { merlin: 3, gladius: 2 }),
    await settle(await addUser()),
  ];
  const db = getDb();
  const fleet = { merlin: 2, gladius: 1 };
  for (const [key, lockedAmount] of Object.entries(fleet)) {
    await db
      .update(stationSpacecrafts)
      .set({ lockedAmount })
      .where(
        and(eq(stationSpacecrafts.stationId, home.id), eq(stationSpacecrafts.spacecraftKey, key))
      );
  }
  const [lead] = await db
    .select()
    .from(stationSpacecrafts)
    .where(
      and(eq(stationSpacecrafts.stationId, home.id), eq(stationSpacecrafts.spacecraftKey, 'merlin'))
    );
  const [trip] = await db
    .insert(spacecraftTrips)
    .values({
      stationSpacecraftId: lead!.id,
      groupSize: 3,
      fromType: 'station',
      fromId: home.id,
      toType: 'station',
      toId: target.id,
      departedAt: new Date(Date.now() - 2_000),
      arrivesAt: new Date(Date.now() - 1_000),
      purpose: 'combat',
      settleFailures: 1,
    })
    .returning();
  const [mission] = await db
    .insert(combatMissions)
    .values({
      userId: home.userId,
      attackerStationId: home.id,
      defenderStationId: target.id,
      outboundTripId: trip!.id,
      attackerFleet: fleet,
      attackerAmount: 3,
    })
    .returning();
  assert.equal(await act(trip!.id, 'flight_home'), 204);
  assert.deepEqual(await fleetOf(home.id, 'merlin'), [3, 0]);
  assert.deepEqual(await fleetOf(home.id, 'gladius'), [2, 0]);
  const [after] = await db.select().from(combatMissions).where(eq(combatMissions.id, mission!.id));
  assert.equal(after?.status, 'resolved');
  const [hit] = await db.select().from(stations).where(eq(stations.id, target.id));
  assert.equal(hit?.integrity, target.integrity);
  assert.deepEqual(await logOf(home.userId), [['flight_home', 'attack', home.name]]);
});

test('a stuck garrison and a stuck freighter of a route end with their ships at home', async () => {
  const userId = await addUser();
  const [home, other] = [await settle(userId, { merlin: 2, courier: 1 }), await settle(userId)];
  await startSupport({
    userId,
    stationId: home.id,
    targetStationId: other.id,
    fleet: { merlin: 2 },
  });
  const [support] = await travelingOf(home.id);
  await fail(support!.id);
  assert.equal(await act(support!.id, 'flight_home'), 204);
  assert.deepEqual(await fleetOf(home.id, 'merlin'), [2, 0]);
  const db = getDb();
  assert.deepEqual(
    await db.select().from(stationGarrisons).where(eq(stationGarrisons.ownerUserId, userId)),
    []
  );

  await setTestResources(home.id, { carbon: 50 });
  await createTransportRoute({
    userId,
    stationId: home.id,
    targetStationId: other.id,
    spacecraftKey: 'courier',
    amount: 1,
    resourceKey: 'carbon',
    keepAmount: 20,
  });
  assert.deepEqual(await stockOf(home.id), { carbon: 20 });
  const [freighter] = await travelingOf(home.id);
  await fail(freighter!.id);
  assert.equal(await act(freighter!.id, 'flight_home'), 204);
  assert.deepEqual(await stockOf(home.id), { carbon: 50 });
  assert.deepEqual(await stockOf(other.id), {});
  assert.deepEqual(await fleetOf(home.id, 'courier'), [1, 0]);
  assert.deepEqual(
    await db.select().from(transportRoutes).where(eq(transportRoutes.fromStationId, home.id)),
    []
  );
});

const addMission = async (
  station: { id: string; userId: string },
  values: Pick<typeof worldMissions.$inferInsert, 'missionType' | 'spacecraftKey' | 'cargo'>
) => {
  const [mission] = await getDb()
    .insert(worldMissions)
    .values({
      userId: station.userId,
      originStationId: station.id,
      targetSectorX: 7,
      targetSectorY: 7,
      departedAt: new Date(Date.now() - 2_000),
      arrivesAt: new Date(Date.now() - 1_000),
      settleFailures: 11,
      retryAt: new Date(Date.now() + 3_600_000),
      ...values,
    })
    .returning();
  return mission!.id;
};

test('a stuck drone is refunded, and a stuck settler docks with its cargo', async () => {
  const home = await settle(await addUser(), { settler: 0 });
  const drone = await addMission(home, {
    missionType: 'expedition',
    spacecraftKey: VOYAGER_DRONE.key,
  });
  assert.equal(await act(drone, 'flight_home'), 204);
  assert.deepEqual(await stockOf(home.id), { ...VOYAGER_DRONE.costs });
  assert.equal(await act(drone, 'flight_home'), 404);

  await setTestResources(home.id, 0);
  const settler = await addMission(home, {
    missionType: 'colonization',
    spacecraftKey: 'settler',
    cargo: { carbon: 300 },
  });
  assert.equal(await act(settler, 'flight_home'), 204);
  assert.deepEqual(await stockOf(home.id), { carbon: 300 });
  assert.deepEqual(await fleetOf(home.id, 'settler'), [1, 0]);
  const rows = await getDb()
    .select({ status: worldMissions.status })
    .from(worldMissions)
    .where(eq(worldMissions.userId, home.userId));
  assert.deepEqual(rows, [{ status: 'cancelled' }, { status: 'cancelled' }]);
});

test('another try clears the waiting time and keeps the count; healthy flights are left alone', async () => {
  const userId = await addUser();
  const { station, back } = await minerWithLoad(userId);
  const mission = await addMission(station, {
    missionType: 'expedition',
    spacecraftKey: VOYAGER_DRONE.key,
  });
  for (const id of [back.id, mission]) assert.equal(await act(id, 'retry_flight'), 204);
  const [trip] = await travelingOf(station.id);
  assert.deepEqual([trip?.settleFailures, trip?.retryAt], [12, null]);
  const [row] = await getDb().select().from(worldMissions).where(eq(worldMissions.id, mission));
  assert.deepEqual([row?.settleFailures, row?.retryAt, row?.status], [11, null, 'traveling']);
  assert.deepEqual(await logOf(userId), [
    ['retry_flight', 'expedition', station.name],
    ['retry_flight', 'mining', station.name],
  ]);
  assert.deepEqual(await toldTo(userId), [], 'a new try changes nothing for the player');

  await getDb()
    .update(spacecraftTrips)
    .set({ settleFailures: 0 })
    .where(eq(spacecraftTrips.id, back.id));
  for (const id of [back.id, randomUUID()]) {
    for (const action of ['retry_flight', 'flight_home'] as const) {
      assert.equal(await act(id, action), 404);
    }
  }
  assert.equal((await settleTripArrival(back)).settled, true);
});

test('without its log entry a flight stays as it was', async () => {
  const { station, back } = await minerWithLoad(await addUser());
  await assert.rejects(applyFlightAction(randomUUID(), back.id, 'flight_home'));
  assert.deepEqual(await fleetOf(station.id, 'mole'), [1, 1]);
  assert.deepEqual(await stockOf(station.id), {});
  assert.equal((await travelingOf(station.id)).length, 1);
});
