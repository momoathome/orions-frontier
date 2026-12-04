import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { and, eq, inArray } from 'drizzle-orm';
import { calculateScannerRange, researchModifiers } from '@orions-frontier/game-config';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import {
  asteroidAssignments,
  asteroids,
  asteroidVeins,
} from '../../src/lib/db/schema/asteroids.js';
import { sectors } from '../../src/lib/db/schema/sectors.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { spawnSlots } from '../../src/lib/db/schema/spawn-slots.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { stationResources } from '../../src/lib/db/schema/station-resources.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import { users } from '../../src/lib/db/schema/users.js';
import { worldSeed } from '../../src/lib/world-config.js';
import { generateSector } from '../../src/lib/world-gen/sector-gen.js';
import {
  listAsteroidVeins,
  sumAsteroidRemainingAmount,
} from '../../src/services/map/repositories/asteroids.js';
import { ensureSector } from '../../src/services/map/sector.js';
import { createAsteroidAssignment } from '../../src/services/mining/assignment.js';
import { settleTripArrival } from '../../src/services/transport/trip-arrivals.js';
import { getUserScannerCoverages } from '../../src/services/station/scanner-coverage.js';
import { getVisibleChunkAsteroids } from '../../src/services/world/asteroid.js';

const userId = randomUUID();
const sectorIds: string[] = [];
const stationIds: string[] = [];

/** Real generated sectors far from other tests: one with a ruin, one with the megastructure. */
const SCANNED = calculateScannerRange(1) + 100;
const RARE: readonly string[] = ['kyber_crystal', 'astatine'];
const findSector = (kind: 'ruin' | 'megastructure') => {
  for (let sectorX = 700; sectorX < 1_400; sectorX += 1) {
    const sector = generateSector(sectorX, 700, worldSeed());
    const landmark = sector.asteroids.find((asteroid) => asteroid.kind === kind);
    // A freighter beyond the scanner of a station next to the landmark.
    const farFreighter = sector.asteroids.some(
      (asteroid) =>
        asteroid.kind === 'freighter' &&
        landmark &&
        Math.hypot(asteroid.x - landmark.x, asteroid.y - landmark.y) > SCANNED
    );
    if (farFreighter) return sector;
  }
  throw new Error(`no ${kind} sector in the search range`);
};

async function wrecksIn(sectorId: string) {
  return getDb().select().from(asteroids).where(eq(asteroids.sectorId, sectorId));
}

/** A station with one scanner level and the given ships, right next to a target. */
async function stationNear(
  sectorId: string,
  target: { x: number; y: number },
  fleet: Record<string, number>
) {
  const id = randomUUID();
  stationIds.push(id);
  const x = target.x + 60;
  await getDb()
    .insert(stations)
    .values({
      id,
      userId,
      sectorId,
      name: `Wreck test ${id.slice(0, 4)}`,
      x,
      y: target.y,
      chunkX: Math.floor(x / 1_000),
      chunkY: Math.floor(target.y / 1_000),
    });
  await getDb()
    .insert(stationBuildings)
    .values([
      { stationId: id, buildingKey: 'scanner', level: 1 },
      // Room for the largest vein of a small freighter.
      { stationId: id, buildingKey: 'warehouse', level: 4 },
    ]);
  await getDb()
    .insert(stationSpacecrafts)
    .values(
      Object.entries(fleet).map(([spacecraftKey, amount]) => ({
        stationId: id,
        spacecraftKey,
        amount,
      }))
    );
  return id;
}

before(async () => {
  await runMigrations();
  await initDb();
  await getDb()
    .insert(users)
    .values({
      id: userId,
      username: `wreck-${userId.slice(0, 8)}`,
      email: `wreck-${userId}@example.test`,
      passwordHash: 'unused',
    });
});

after(async () => {
  const db = getDb();
  await db.transaction(async (tx) => {
    const fleets = tx
      .select({ id: stationSpacecrafts.id })
      .from(stationSpacecrafts)
      .where(inArray(stationSpacecrafts.stationId, stationIds));
    await tx.delete(spacecraftTrips).where(inArray(spacecraftTrips.stationSpacecraftId, fleets));
    await tx.delete(asteroidAssignments).where(inArray(asteroidAssignments.stationId, stationIds));
  });
  await db.delete(stationBuildings).where(inArray(stationBuildings.stationId, stationIds));
  await db.delete(stationSpacecrafts).where(inArray(stationSpacecrafts.stationId, stationIds));
  await db.delete(stationResources).where(inArray(stationResources.stationId, stationIds));
  await db.delete(stations).where(inArray(stations.id, stationIds));
  await db.delete(users).where(eq(users.id, userId));
  await db.delete(asteroids).where(inArray(asteroids.sectorId, sectorIds));
  await db.delete(spawnSlots).where(inArray(spawnSlots.sectorId, sectorIds));
  await db.delete(sectors).where(inArray(sectors.id, sectorIds));
  await closeDb();
});

test('a new sector stores its wrecks; only salvagers take them, and a freighter is salvaged out', async () => {
  const generated = findSector('ruin');
  const sectorId = await ensureSector(getDb(), generated.sectorX, generated.sectorY);
  sectorIds.push(sectorId);
  const stored = await wrecksIn(sectorId);
  for (const kind of ['freighter', 'ruin'] as const) {
    assert.equal(
      stored.filter((row) => row.kind === kind).length,
      generated.asteroids.filter((asteroid) => asteroid.kind === kind).length,
      kind
    );
  }

  const ruin = stored.find((row) => row.kind === 'ruin')!;
  const ruinStation = await stationNear(sectorId, ruin, { mole: 1, collector: 1 });
  const assign = (stationId: string, asteroidId: string, spacecraftKey: string) =>
    createAsteroidAssignment({ userId, stationId, asteroidId, spacecraftKey, assignedAmount: 1 });
  await assert.rejects(assign(ruinStation, ruin.id, 'mole'), /Only salvagers recover/);
  await assign(ruinStation, ruin.id, 'collector');

  // Without any research the ruin still shows, and yields, its Kyber or Astatine.
  const noResearch = researchModifiers({}).visibleResources;
  const ruinVeins = await listAsteroidVeins(getDb(), ruin.id, noResearch);
  const generatedRuin = generated.asteroids.find((asteroid) => asteroid.kind === 'ruin')!;
  assert.equal(ruinVeins.length, generatedRuin.veins.length);
  assert.ok(ruinVeins.some((vein) => RARE.includes(vein.resourceKey)));
  assert.equal(
    await sumAsteroidRemainingAmount(getDb(), ruin.id, noResearch),
    generatedRuin.veins.reduce((sum, vein) => sum + vein.remainingAmount, 0)
  );

  // The smallest freighter, salvaged leg by leg until it is gone and its cargo is home.
  const freighters = stored.filter((row) => row.kind === 'freighter');
  const veins = await getDb()
    .select()
    .from(asteroidVeins)
    .where(
      inArray(
        asteroidVeins.asteroidId,
        freighters.map((row) => row.id)
      )
    );
  const reserve = (id: string) =>
    veins
      .filter((vein) => vein.asteroidId === id)
      .reduce((sum, vein) => sum + vein.remainingAmount, 0);
  const freighter = freighters.sort((left, right) => reserve(left.id) - reserve(right.id))[0]!;
  const freighterVeins = veins.filter((vein) => vein.asteroidId === freighter.id);
  const station = await stationNear(sectorId, freighter, { mole: 1, collector: 4 });
  await assert.rejects(assign(station, freighter.id, 'mole'), /Only salvagers recover/);
  const { id } = await createAsteroidAssignment({
    userId,
    stationId: station,
    asteroidId: freighter.id,
    spacecraftKey: 'collector',
    assignedAmount: 4,
  });
  for (let leg = 0; ; leg += 1) {
    assert.ok(leg < 100, 'the salvagers never emptied the freighter');
    const [trip] = await getDb()
      .select()
      .from(spacecraftTrips)
      .where(and(eq(spacecraftTrips.assignmentId, id), eq(spacecraftTrips.status, 'traveling')));
    if (!trip) break;
    assert.equal((await settleTripArrival(trip)).settled, true);
  }
  const delivered = await getDb()
    .select()
    .from(stationResources)
    .where(eq(stationResources.stationId, station));
  for (const vein of freighterVeins) {
    assert.equal(
      delivered.find((row) => row.resourceKey === vein.resourceKey)?.amount,
      vein.remainingAmount,
      vein.resourceKey
    );
  }
  assert.equal(
    (await getDb().select().from(asteroids).where(eq(asteroids.id, freighter.id))).length,
    0
  );
});

test('the megastructure and freighters show their shape outside coverage, like asteroids', async () => {
  const generated = findSector('megastructure');
  const sectorId = await ensureSector(getDb(), generated.sectorX, generated.sectorY);
  sectorIds.push(sectorId);
  const stored = await wrecksIn(sectorId);
  const megastructure = stored.find((row) => row.kind === 'megastructure')!;
  assert.equal(megastructure.size, 'massive');
  const station = await stationNear(sectorId, megastructure, { mole: 1, collector: 1 });
  await assert.rejects(
    createAsteroidAssignment({
      userId,
      stationId: station,
      asteroidId: megastructure.id,
      spacecraftKey: 'mole',
      assignedAmount: 1,
    }),
    /Only salvagers recover/
  );

  const listed = await getVisibleChunkAsteroids(
    {
      minChunkX: Math.min(...stored.map((row) => row.chunkX)),
      maxChunkX: Math.max(...stored.map((row) => row.chunkX)),
      minChunkY: Math.min(...stored.map((row) => row.chunkY)),
      maxChunkY: Math.max(...stored.map((row) => row.chunkY)),
    },
    await getUserScannerCoverages(userId),
    researchModifiers({}).visibleResources
  );
  const gate = listed.find((asteroid) => asteroid.id === megastructure.id);
  assert.equal(gate?.scanned, true);
  assert.ok(gate.primaryResourceKey && RARE.includes(gate.primaryResourceKey));
  // Freighters farther than the scanner reaches are listed without their contents.
  const far = listed.find(
    (asteroid) =>
      asteroid.kind === 'freighter' &&
      Math.hypot(asteroid.x - megastructure.x, asteroid.y - megastructure.y) > SCANNED
  );
  assert.ok(far, 'no freighter outside coverage in this sector');
  assert.equal(far.scanned, false);
  assert.equal(far.primaryResourceKey, null);
});
