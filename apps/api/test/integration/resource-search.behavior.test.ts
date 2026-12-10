import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { AsteroidKind } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { asteroids, asteroidVeins } from '../../src/lib/db/schema/asteroids.js';
import {
  acceptRequest,
  applyToAlliance,
  createAlliance,
  getMyAlliance,
} from '../../src/services/alliance/index.js';
import { searchVisibleResource } from '../../src/services/world/asteroid.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  grantResearch,
} from '../helpers/fixtures.js';

const userIds: string[] = [];
const sectorIds: string[] = [];
// A strip of world no other test uses, so foreign asteroids cannot show up in the hits.
const baseX = 300_000 + Math.floor(Math.random() * 600) * 1_000;

before(async () => {
  await runMigrations();
  await initDb();
});

after(async () => {
  await deleteTestData({ userIds, sectorIds });
  await closeDb();
});

async function insertKyber(sectorId: string, kind: AsteroidKind, dx: number, amount = 100) {
  const id = randomUUID();
  const x = baseX + dx;
  await getDb()
    .insert(asteroids)
    .values({
      id,
      sectorId,
      x,
      y: 0,
      chunkX: Math.floor(x / 1_000),
      chunkY: 0,
      kind,
      size: 'small',
    });
  await getDb().insert(asteroidVeins).values({
    asteroidId: id,
    veinType: 'primary',
    resourceKey: 'kyber_crystal',
    remainingAmount: amount,
  });
  return id;
}

test('resource search lists only scanned hits the viewer may see, nearest first', async () => {
  const [viewer, ally] = await Promise.all(
    [1, 2].map(() => createTestUser({ createdAt: new Date(Date.now() - 48 * 60 * 60 * 1_000) }))
  );
  userIds.push(viewer!.id, ally!.id);
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  // Scanner level 1 reaches 1 000 units.
  await createTestStation({ userId: viewer!.id, sectorId: sector.id, x: baseX, y: 0 });
  await createTestStation({ userId: ally!.id, sectorId: sector.id, x: baseX + 5_000, y: 0 });

  const farAsteroid = await insertKyber(sector.id, 'asteroid', 800);
  const nearAsteroid = await insertKyber(sector.id, 'asteroid', 200);
  const wreck = await insertKyber(sector.id, 'freighter', 500);
  await insertKyber(sector.id, 'asteroid', 300, 0); // mined out
  const allyAsteroid = await insertKyber(sector.id, 'asteroid', 5_100);

  const search = async () =>
    (await searchVisibleResource(viewer!.id, 'kyber_crystal', { x: baseX, y: 0 })).hits.map(
      (hit) => hit.id
    );

  assert.deepEqual(await search(), [wreck], 'wrecks show every resource without research');
  const wrecks = await searchVisibleResource(viewer!.id, 'wreck', { x: baseX, y: 0 });
  assert.deepEqual(
    wrecks.hits.map((hit) => hit.id),
    [wreck],
    'the wreck search skips asteroids and anything outside the scanner'
  );

  await grantResearch(viewer!.id, { spectral_analysis: 1 });
  assert.deepEqual(await search(), [nearAsteroid, wreck, farAsteroid]);

  const tag = `S${Math.random().toString(36).slice(2, 6)}`;
  const alliance = (await createAlliance(viewer!.id, { tag, name: `Search ${tag}` })).alliance!;
  await applyToAlliance(ally!.id, alliance.id, '');
  const request = (await getMyAlliance(viewer!.id)).requests.find((r) => r.userId === ally!.id);
  await acceptRequest(viewer!.id, request!.id);
  assert.ok(!(await search()).includes(allyAsteroid), 'no alliance radar without research');

  await grantResearch(viewer!.id, { linked_alliance_scanner: 1 });
  assert.equal((await search()).at(-1), allyAsteroid, 'alliance coverage counts');
});
