import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { closeDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  setTestResources,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

// Routes without another HTTP test. The strict test serializer turns every field outside the
// response schema into a 500, so "no 5xx" here means "the answer matches its documented contract".
const app = await buildTestApp();
let userId = '';
let sectorId = '';
let station = '';
let headers: ReturnType<typeof authHeaders>;

before(async () => {
  await runMigrations();
  await initDb();
  const user = await createTestUser();
  const sector = await createTestSector();
  userId = user.id;
  sectorId = sector.id;
  station = (await createTestStation({ userId, sectorId })).id;
  await setTestResources(station, 100_000);
  headers = authHeaders(app, userId);
});

after(async () => {
  await deleteTestData({ userIds: [userId], sectorIds: [sectorId] });
  await app.close();
  await closeDb();
});

const call = async (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object) => {
  const response = await app.inject({ method, url, headers, ...(payload && { payload }) });
  assert.ok(
    response.statusCode < 500,
    `${method} ${url} -> ${response.statusCode} ${response.body}`
  );
  return response;
};

test('read routes answer 200 within their contract', async () => {
  assert.equal((await app.inject('/api/health')).statusCode, 200);
  for (const url of [
    '/api/stations',
    `/api/stations/${station}/buildings`,
    `/api/stations/${station}/defense`,
    `/api/stations/${station}/mining-assignments`,
    `/api/stations/${station}/spacecrafts`,
    '/api/me/research',
    '/api/me/world-missions',
    `/api/world/frontier?stationId=${station}`,
    '/api/world/trips?minChunkX=-1&maxChunkX=1&minChunkY=-1&maxChunkY=1',
    '/api/world/battles?minChunkX=-1&maxChunkX=1&minChunkY=-1&maxChunkY=1',
  ]) {
    assert.equal((await call('GET', url)).statusCode, 200, url);
  }
});

test('write routes start and cancel within their contract', async () => {
  const defense = `/api/stations/${station}/defense/armor_plating/upgrade`;
  assert.ok((await call('POST', defense)).statusCode < 300);
  assert.equal((await call('DELETE', defense)).statusCode, 204);

  const research = '/api/me/research/extraction_algorithms';
  assert.ok((await call('POST', research, { stationId: station })).statusCode < 300);
  assert.equal((await call('DELETE', research)).statusCode, 204);

  await call('POST', `/api/stations/${station}/spacecrafts/build`, {
    orders: [{ spacecraftKey: 'merlin', amount: 1 }],
  });
  await call('DELETE', `/api/stations/${station}/buildings/warehouse/upgrade`);
  await call('POST', `/api/stations/${station}/expeditions`, { sectorX: 0, sectorY: 0 });
  await call('POST', `/api/stations/${station}/colonies`, {
    slotId: randomUUID(),
    cargo: {},
    name: 'Contract',
  });
});

test('unknown ids answer 404 with the shared error body', async () => {
  for (const response of [
    await call('GET', `/api/me/combats/${randomUUID()}`),
    await call('DELETE', `/api/asteroids/${randomUUID()}/assignments/${randomUUID()}`),
  ]) {
    assert.equal(response.statusCode, 404);
    assert.equal(typeof response.json<{ error: { code: string } }>().error.code, 'string');
  }
});
