import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { inArray } from 'drizzle-orm';
import { SETTLER_KEY } from '@orions-frontier/game-config';
import type { SectorMapResponse, SlotMapResponse } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import { startColonization } from '../../src/services/missions/world-mission.js';
import { ensureSector } from '../../src/services/map/sector.js';
import { WORLD_CONFIG, worldSeed } from '../../src/lib/world-config.js';
import { generateSector } from '../../src/lib/world-gen/sector-gen.js';
import { createStation } from '../../src/services/station/station.js';
import {
  createTestUser,
  deleteTestData,
  grantResearch,
  setTestResources,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const app = await buildTestApp();
const userIds: string[] = [];
let sectorId = '';
let colonySectorId = '';

const newUser = async () => {
  const user = await createTestUser();
  userIds.push(user.id);
  return user.id;
};
const fetchSlots = async (userId: string) => {
  const response = await app.inject({
    method: 'GET',
    url: '/api/world/spawn-slots',
    headers: authHeaders(app, userId),
  });
  assert.equal(response.statusCode, 200);
  return response.json<SlotMapResponse>();
};

const fetchSectorMap = async (userId: string, stationId: string) => {
  const response = await app.inject({
    method: 'GET',
    url: `/api/world/sectors?stationId=${stationId}`,
    headers: authHeaders(app, userId),
  });
  assert.equal(response.statusCode, 200);
  return response.json<SectorMapResponse>();
};

before(async () => {
  await runMigrations();
  await initDb();
  sectorId = await getDb().transaction((tx) => ensureSector(tx, 610, 600));
  colonySectorId = await getDb().transaction((tx) => ensureSector(tx, 611, 600));
});

after(async () => {
  const owners = await getDb()
    .select({ userId: stations.userId })
    .from(stations)
    .where(inArray(stations.sectorId, [sectorId, colonySectorId]));
  await deleteTestData({
    userIds: [...userIds, ...owners.map((row) => row.userId)],
    sectorIds: [sectorId, colonySectorId],
  });
  await app.close();
  await closeDb();
});

test('a new player sees every slot, with the free one nearest the center preselected', async () => {
  const founderId = await newUser();
  const founded = await createStation(founderId, { name: 'Taken Spot', sectorId });
  const map = await fetchSlots(await newUser());

  const free = map.slots.filter((slot) => slot.state === 'free');
  const nearest = free.reduce((best, slot) =>
    slot.x ** 2 + slot.y ** 2 < best.x ** 2 + best.y ** 2 ? slot : best
  );
  assert.equal(map.preselectedSlotId, nearest.id);
  const taken = map.slots.find((slot) => slot.x === founded.x && slot.y === founded.y);
  assert.ok(taken);
  assert.equal(taken.state, 'occupied');
  assert.deepEqual(taken.station, { name: 'Taken Spot', ownerType: 'player' });
  assert.ok(map.sectors.some((sector) => sector.sectorX === 610 && sector.sectorY === 600));
});

const chunk = (sector: number, axis: 'WIDTH' | 'HEIGHT') =>
  (sector * WORLD_CONFIG.SECTOR[axis]) / WORLD_CONFIG.CHUNK_SIZE;

test('the start view holds no more than anyone sees outside scanner coverage', async () => {
  const viewerId = await newUser();
  const map = await fetchSlots(viewerId);
  // Asteroids are bare positions and sizes: no id to look up, no veins or amounts.
  assert.ok(map.asteroids.length > 0);
  assert.ok(map.asteroids.every((rock) => Object.keys(rock).sort().join() === 'size,x,y'));

  // Without a station there is no coverage, so the chunk view has no details or debris.
  const response = await app.inject({
    method: 'GET',
    // The chunks around the center of sector (610, 600).
    url: `/api/world/chunks?minChunkX=${chunk(610, 'WIDTH') - 3}&maxChunkX=${chunk(610, 'WIDTH') + 3}&minChunkY=${chunk(600, 'HEIGHT') - 3}&maxChunkY=${chunk(600, 'HEIGHT') + 3}`,
    headers: authHeaders(app, viewerId),
  });
  assert.equal(response.statusCode, 200);
  const chunks = response.json<{ asteroids: { scanned: boolean; kind: string }[] }>();
  assert.ok(chunks.asteroids.length > 0);
  assert.ok(chunks.asteroids.every((rock) => !rock.scanned));
  // Wrecks show their shape like rock; battle debris needs coverage.
  assert.ok(chunks.asteroids.every((rock) => rock.kind !== 'debris'));
});

test('founding on a slot taken meanwhile answers with a conflict', async () => {
  const map = await fetchSlots(await newUser());
  const slot = map.slots.find(
    (candidate) => candidate.state === 'free' && candidate.sectorX === 610
  )!;
  await createStation(await newUser(), { name: 'Faster', slotId: slot.id });

  const response = await app.inject({
    method: 'POST',
    url: '/api/stations',
    headers: authHeaders(app, await newUser()),
    payload: { name: 'Slower', slotId: slot.id },
  });
  assert.equal(response.statusCode, 409);
  assert.equal(
    response.json<{ error: { details: { reason: string } } }>().error.details.reason,
    'slot_taken'
  );
});

test('the sector map shows slot states, settler times and the frontier, but no mission details', async () => {
  const userId = await newUser();
  const station = await createStation(userId, { name: 'Mapper', sectorId });
  const hidden = await fetchSectorMap(userId, station.id);
  assert.ok(hidden.slots.some((slot) => slot.x === station.x && slot.y === station.y));
  // Places for colonies appear only with Colony Logistics.
  assert.ok(hidden.slots.every((slot) => slot.state === 'occupied'));
  await grantResearch(userId, { colony_logistics: 1 });
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId: station.id, spacecraftKey: SETTLER_KEY, amount: 1 });
  await setTestResources(station.id, { carbon: 5000, titanium: 5000, hydrogenium: 5000 });
  const before = await fetchSectorMap(userId, station.id);
  const target = before.slots.find((slot) => slot.state === 'free' && slot.sectorX === 611)!;
  await startColonization({
    userId,
    stationId: station.id,
    slotId: target.id,
    cargo: { carbon: 250, titanium: 300, hydrogenium: 275 },
    name: 'Reserved',
  });

  const map = await fetchSectorMap(userId, station.id);
  const reserved = map.slots.find((slot) => slot.id === target.id)!;
  assert.deepEqual(Object.keys(reserved).sort(), [
    'blockedBy',
    'distance',
    'id',
    'sectorX',
    'sectorY',
    'state',
    'station',
    'travelHours',
    'x',
    'y',
  ]);
  assert.equal(reserved.state, 'reserved');
  assert.equal(reserved.station, null);
  assert.ok(reserved.travelHours > 0);
  assert.equal(reserved.blockedBy, 'settler');
  // Only the own settler shows; to others the slot is just reserved.
  const otherId = await newUser();
  await grantResearch(otherId, { colony_logistics: 1 });
  const other = await createStation(otherId, { name: 'Onlooker', sectorId });
  const seen = (await fetchSectorMap(otherId, other.id)).slots;
  const seenReserved = seen.find((slot) => slot.id === target.id);
  assert.deepEqual([seenReserved?.state, seenReserved?.blockedBy], ['reserved', null]);
  assert.ok(seen.filter((slot) => slot.sectorX === 610).every((s) => s.blockedBy === 'station'));
  const colonySector = map.sectors.find(
    (sector) => sector.sectorX === 611 && sector.sectorY === 600
  );
  // Scenery is stored with the sector and matches its generation.
  assert.deepEqual(colonySector?.features, generateSector(611, 600, worldSeed()).features);
  assert.ok(map.targets.length > 0);
  assert.ok(
    map.targets.every(
      (t) => !map.sectors.some((s) => s.sectorX === t.sectorX && s.sectorY === t.sectorY)
    )
  );
  assert.equal(map.colonization.stations, 2);
});
