import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { and, eq, ne } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { asteroids } from '../../src/lib/db/schema/asteroids.js';
import { worldSeed } from '../../src/lib/world-config.js';
import { generateSector } from '../../src/lib/world-gen/sector-gen.js';
import { createTestUser, deleteTestData } from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const app = await buildTestApp();
const userIds: string[] = [];
const sectorIds: string[] = [];
const SECTOR = { sectorX: 650, sectorY: 600 };

const wrecksOf = (sectorX: number, sectorY: number) =>
  generateSector(sectorX, sectorY, worldSeed())
    .asteroids.filter((rock) => rock.kind !== 'asteroid')
    .map(({ kind, x, y }) => `${kind}@${x},${y}`)
    .sort();

before(async () => {
  await runMigrations();
  await initDb();
  userIds.push((await createTestUser()).id, (await createTestUser({ role: 'admin' })).id);
});

after(async () => {
  await deleteTestData({ userIds, sectorIds });
  await app.close();
  await closeDb();
});

test('only admins list wrecks and unlock sectors', async () => {
  const headers = authHeaders(app, userIds[0]!);
  const list = await app.inject({ method: 'GET', url: '/api/admin/wrecks', headers });
  const unlock = await app.inject({
    method: 'POST',
    url: '/api/admin/sectors',
    headers,
    payload: SECTOR,
  });
  assert.equal(list.statusCode, 403);
  assert.equal(unlock.statusCode, 403);
});

test('the wreck list is what the seed generates, ring by ring', async () => {
  const response = await app.inject({
    method: 'GET',
    url: '/api/admin/wrecks?radius=1',
    headers: authHeaders(app, userIds[1]!),
  });
  assert.equal(response.statusCode, 200);
  const { wrecks } = response.json<{
    wrecks: {
      kind: string;
      x: number;
      y: number;
      sectorX: number;
      sectorY: number;
      ring: number;
    }[];
  }>();
  const expected = [-1, 0, 1].flatMap((sy) => [-1, 0, 1].flatMap((sx) => wrecksOf(sx, sy)));
  assert.deepEqual(wrecks.map(({ kind, x, y }) => `${kind}@${x},${y}`).sort(), expected.sort());
  assert.ok(wrecks.every((w) => w.ring === Math.max(Math.abs(w.sectorX), Math.abs(w.sectorY))));
});

test('unlocking stores the generated wrecks, and is refused in production', async () => {
  const headers = authHeaders(app, userIds[1]!);
  const response = await app.inject({
    method: 'POST',
    url: '/api/admin/sectors',
    headers,
    payload: SECTOR,
  });
  assert.equal(response.statusCode, 200);
  const { sectorId } = response.json<{ sectorId: string }>();
  sectorIds.push(sectorId);
  const stored = await getDb()
    .select({ kind: asteroids.kind, x: asteroids.x, y: asteroids.y })
    .from(asteroids)
    .where(and(eq(asteroids.sectorId, sectorId), ne(asteroids.kind, 'asteroid')));
  assert.ok(stored.length > 0, 'sector 650:600 holds freighters');
  assert.deepEqual(
    stored.map(({ kind, x, y }) => `${kind}@${x},${y}`).sort(),
    wrecksOf(SECTOR.sectorX, SECTOR.sectorY)
  );

  const previous = process.env['NODE_ENV'];
  process.env['NODE_ENV'] = 'production';
  try {
    const refused = await app.inject({
      method: 'POST',
      url: '/api/admin/sectors',
      headers,
      payload: { sectorX: 651, sectorY: 600 },
    });
    assert.equal(refused.statusCode, 403);
  } finally {
    process.env['NODE_ENV'] = previous;
  }
});
