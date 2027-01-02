import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { and, desc, eq } from 'drizzle-orm';
import { TRAVEL_SPEED_FACTOR, warpCost } from '@orions-frontier/game-config';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { asteroids, asteroidVeins } from '../../src/lib/db/schema/asteroids.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationResources } from '../../src/lib/db/schema/station-resources.js';
import { createRealtimeExecutionContext } from '../../src/lib/game-execution-context.js';
import { createAsteroidAssignment } from '../../src/services/mining/assignment.js';
import { settleTripArrival } from '../../src/services/transport/trip-arrivals.js';
import { getAsteroidById, getVisibleWorldMovements } from '../../src/services/world/index.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  grantResearch,
  setTestResources,
} from '../helpers/fixtures.js';

const DISTANCE = 4_000;
const MOLE = { speed: 80, crew: 2 };
// One Mole, both legs: what a warped assignment pays per cycle.
const COST = warpCost(DISTANCE, MOLE.crew, 2);
const NORMAL_MS = (DISTANCE / (MOLE.speed * TRAVEL_SPEED_FACTOR)) * 3_600_000;

let userId = '';
let stationId = '';
let sectorId = '';
const asteroidId = randomUUID();

before(async () => {
  await runMigrations();
  await initDb();
  const sector = await createTestSector();
  sectorId = sector.id;
  const x = sector.sectorX * 1_000;
  const y = sector.sectorY * 1_000;
  userId = (await createTestUser()).id;
  stationId = (await createTestStation({ userId, sectorId, x, y })).id;
  await getDb()
    .insert(asteroids)
    .values({
      id: asteroidId,
      sectorId,
      x: x + DISTANCE,
      y,
      chunkX: Math.floor((x + DISTANCE) / 1_000),
      chunkY: Math.floor(y / 1_000),
      size: 'small',
    });
  await getDb()
    .insert(asteroidVeins)
    .values({ asteroidId, veinType: 'primary', resourceKey: 'carbon', remainingAmount: 10_000 });
});

after(async () => {
  await deleteTestData({ userIds: [userId], sectorIds: [sectorId] });
  await closeDb();
});

const assign = (context = createRealtimeExecutionContext()) =>
  createAsteroidAssignment(
    { userId, asteroidId, stationId, spacecraftKey: 'mole', assignedAmount: 1, warp: true },
    context
  );
const hydrogenium = async () =>
  (
    await getDb()
      .select({ amount: stationResources.amount })
      .from(stationResources)
      .where(
        and(
          eq(stationResources.stationId, stationId),
          eq(stationResources.resourceKey, 'hydrogenium')
        )
      )
  )[0]?.amount;
const latestTrip = async (assignmentId: string) =>
  (
    await getDb()
      .select()
      .from(spacecraftTrips)
      .where(eq(spacecraftTrips.assignmentId, assignmentId))
      .orderBy(desc(spacecraftTrips.departedAt))
      .limit(1)
  )[0]!;
const duration = (trip: { departedAt: Date; arrivesAt: Date }) =>
  trip.arrivesAt.getTime() - trip.departedAt.getTime();

test('warp needs the research and the Hydrogenium of both legs up front', async () => {
  await setTestResources(stationId, { hydrogenium: COST });
  await assert.rejects(assign(), /Requires Warp Drive research/);

  await grantResearch(userId, { warp_drive: 1 });
  await setTestResources(stationId, { hydrogenium: COST - 1 });
  await assert.rejects(assign(), /Not enough Hydrogenium to warp/);
  assert.equal(await hydrogenium(), COST - 1);
});

test('a warped cycle halves both legs, and the next cycle without fuel flies normally', async () => {
  await setTestResources(stationId, { hydrogenium: COST });
  const context = createRealtimeExecutionContext(new Date('2043-01-01T00:00:00.000Z'));
  const { id } = await assign(context);
  assert.equal(await hydrogenium(), 0);

  const outbound = await latestTrip(id);
  assert.equal(outbound.warp, true);
  assert.equal(duration(outbound), Math.round(NORMAL_MS / 2));
  const detail = await getAsteroidById(asteroidId, userId);
  assert.equal(detail?.assignments[0]?.warpFuelPerTrip, COST, 'the owner sees what a cycle costs');
  // The owner's map marks the flight.
  const chunk = (value: number) => Math.floor(value / 1_000);
  const [minX, y] = [chunk(outbound.fromX) - 1, chunk(outbound.fromY)];
  const range = { minChunkX: minX, maxChunkX: minX + 6, minChunkY: y - 1, maxChunkY: y + 1 };
  const seen = (await getVisibleWorldMovements(range, userId, outbound.departedAt)).find(
    (movement) => movement.id === outbound.id
  );
  assert.equal(seen?.kind === 'own_trip' && seen.warp, true);

  await settleTripArrival(outbound, context.at(outbound.arrivesAt));
  const back = await latestTrip(id);
  assert.equal(back.purpose, 'mining_return');
  assert.equal(back.warp, true, 'the outbound leg paid for the way back');
  assert.equal(duration(back), Math.round(NORMAL_MS / 2));

  // The station has no Hydrogenium left: the miner keeps working at normal speed and says so once.
  const { events } = await settleTripArrival(back, context.at(back.arrivesAt));
  assert.ok(events.some((event) => event.type === 'warp_skipped'));
  const next = await latestTrip(id);
  assert.equal(next.purpose, 'mine');
  assert.equal(next.warp, false);
  assert.equal(duration(next), Math.round(NORMAL_MS));
});
