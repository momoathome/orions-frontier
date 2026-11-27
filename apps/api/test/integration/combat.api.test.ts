import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { and, eq, inArray } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { combatMissions } from '../../src/lib/db/schema/combat-missions.js';
import { asteroids } from '../../src/lib/db/schema/asteroids.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { settleTripArrival } from '../../src/services/transport/trip-arrivals.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const app = await buildTestApp();
let attackerUserId = '';
let defenderUserId = '';
let attackerStationId = '';
let defenderStationId = '';
let sectorId = '';
let headers: ReturnType<typeof authHeaders>;

before(async () => {
  await runMigrations();
  await initDb();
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
  headers = authHeaders(app, attacker.id);
  await getDb().insert(stationSpacecrafts).values({
    stationId: attackerStation.id,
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
});

after(async () => {
  await deleteTestData({ userIds: [attackerUserId, defenderUserId], sectorIds: [sectorId] });
  await app.close();
  await closeDb();
});

test('combat endpoints start an attack whose debris salvagers mine out', async () => {
  const invalid = await app.inject({
    method: 'POST',
    url: `/api/stations/${attackerStationId}/attacks`,
    headers,
    payload: { targetStationId: defenderStationId, fleet: { merlin: 0 } },
  });
  assert.equal(invalid.statusCode, 400);

  // Above int4 must be a 400 at the boundary, not a Postgres 22003 surfacing as 500.
  const oversizedAttack = await app.inject({
    method: 'POST',
    url: `/api/stations/${attackerStationId}/attacks`,
    headers,
    payload: { targetStationId: defenderStationId, fleet: { merlin: 3_000_000_000 } },
  });
  assert.equal(oversizedAttack.statusCode, 400);
  assert.equal(oversizedAttack.json().error.code, 'VALIDATION_ERROR');

  const attack = await app.inject({
    method: 'POST',
    url: `/api/stations/${attackerStationId}/attacks`,
    headers,
    payload: { targetStationId: defenderStationId, fleet: { merlin: 3 } },
  });
  assert.equal(attack.statusCode, 201);
  const attackId = attack.json<{ id: string }>().id;
  await settleCombat(attackId);

  const reports = await app.inject({ method: 'GET', url: '/api/me/combats', headers });
  assert.equal(reports.statusCode, 200);
  assert.equal(reports.json()[0].status, 'resolved');
  assert.equal(reports.json()[0].winner, 'attacker');

  const [field] = await getDb()
    .select()
    .from(asteroids)
    .where(and(eq(asteroids.sectorId, sectorId), eq(asteroids.kind, 'debris')));
  const debris = await app.inject({ method: 'GET', url: `/api/asteroids/${field!.id}`, headers });
  assert.equal(debris.statusCode, 200);
  assert.equal(debris.json().kind, 'debris');
  // Only the three Moles fell; the Merlins won without a loss.
  assert.deepEqual(
    Object.fromEntries(
      debris
        .json()
        .veins.map((vein: { resourceKey: string; remainingAmount: number }) => [
          vein.resourceKey,
          vein.remainingAmount,
        ])
    ),
    { carbon: 72, titanium: 54, hydrogenium: 45 }
  );

  await getDb().insert(stationSpacecrafts).values({
    stationId: attackerStationId,
    spacecraftKey: 'collector',
    amount: 1,
  });
  const salvage = await app.inject({
    method: 'POST',
    url: `/api/asteroids/${field!.id}/assignments`,
    headers,
    payload: { stationId: attackerStationId, spacecraftKey: 'collector', assignedAmount: 1 },
  });
  assert.equal(salvage.statusCode, 201);
  await settleSalvage(salvage.json().assignmentId);

  const depleted = await app.inject({
    method: 'GET',
    url: `/api/asteroids/${field!.id}`,
    headers,
  });
  assert.equal(depleted.statusCode, 404);
});

async function settleCombat(missionId: string): Promise<void> {
  const [mission] = await getDb()
    .select()
    .from(combatMissions)
    .where(eq(combatMissions.id, missionId));
  await settleTrip(mission!.outboundTripId);
  const [returning] = await getDb()
    .select()
    .from(combatMissions)
    .where(eq(combatMissions.id, missionId));
  await settleTrip(returning!.returnTripId!);
}

/** Settles the salvager's mining legs until the debris is gone. */
async function settleSalvage(assignmentId: string): Promise<void> {
  for (let leg = 0; leg < 20; leg += 1) {
    const [trip] = await getDb()
      .select()
      .from(spacecraftTrips)
      .where(
        and(
          eq(spacecraftTrips.assignmentId, assignmentId),
          inArray(spacecraftTrips.purpose, ['mine', 'mining_return']),
          eq(spacecraftTrips.status, 'traveling')
        )
      );
    if (!trip) return;
    await settleTrip(trip.id);
  }
  assert.fail('the salvager never emptied the debris');
}

async function settleTrip(tripId: string): Promise<void> {
  const [trip] = await getDb().select().from(spacecraftTrips).where(eq(spacecraftTrips.id, tripId));
  assert.equal((await settleTripArrival(trip!)).settled, true);
}

test('the attack forecast answers only for stations inside the scanner', async () => {
  const forecast = await app.inject({
    method: 'POST',
    url: `/api/stations/${attackerStationId}/attacks/forecast`,
    headers,
    payload: { targetStationId: defenderStationId, fleet: { merlin: 3 } },
  });
  assert.equal(forecast.statusCode, 200);
  assert.equal(forecast.json<{ winChance: string }>().winChance, 'high');

  const hidden = await createTestStation({
    userId: defenderUserId,
    sectorId,
    name: 'Hidden',
    x: 50_000,
  });
  const unseen = await app.inject({
    method: 'POST',
    url: `/api/stations/${attackerStationId}/attacks/forecast`,
    headers,
    payload: { targetStationId: hidden.id, fleet: { merlin: 3 } },
  });
  assert.equal(unseen.statusCode, 404);
});
