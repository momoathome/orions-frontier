import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { AdminServer } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { backups, errorCounts } from '../../src/lib/db/schema/server-state.js';
import {
  countError,
  getServerState,
  pruneErrorCounts,
  storeErrorCounts,
} from '../../src/services/admin/server-state.js';
import { runExclusiveWorldTick } from '../../src/services/simulation/index.js';
import { createTestUser, deleteTestData } from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const app = await buildTestApp();
const userIds: string[] = [];
const clear = async () => {
  await getDb().delete(errorCounts);
  await getDb().delete(backups);
};

before(async () => {
  await runMigrations();
  await initDb();
  await clear();
});
after(async () => {
  await clear();
  await deleteTestData({ userIds });
  await app.close();
  await closeDb();
});

const NOW = new Date('2026-05-02T12:30:00.000Z');
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
const idle = { lastTick: { finishedAt: NOW.toISOString(), durationMs: 5 }, waitingMs: 0 };

test('errors of the last day are summed per message, and older ones are deleted', async () => {
  const tick = { source: 'server', message: 'Tick failed' } as const;
  countError(tick, hoursAgo(30));
  countError(tick, hoursAgo(3));
  countError(tick, hoursAgo(1));
  await storeErrorCounts();
  countError(tick, hoursAgo(1));
  countError({ source: 'browser', message: `a\0b${'x'.repeat(500)}` }, NOW);
  await storeErrorCounts();
  await storeErrorCounts();

  const { errors } = await getServerState(idle, NOW);
  assert.deepEqual([errors.server, errors.browser, errors.kinds], [3, 1, 2]);
  assert.deepEqual(
    errors.newest.map(({ source, count, lastAt }) => [source, count, lastAt]),
    [
      ['browser', 1, NOW.toISOString()],
      ['server', 3, hoursAgo(1).toISOString()],
    ]
  );
  assert.equal(errors.newest[0]?.message.length, 300);

  await pruneErrorCounts(NOW);
  assert.equal((await getDb().select().from(errorCounts)).length, 3);
});

test('the state names the last backup and whether the simulation keeps up', async () => {
  assert.equal((await getServerState(idle, NOW)).backup, null);
  await getDb()
    .insert(backups)
    .values([
      { finishedAt: hoursAgo(5), sizeBytes: 3_000_000_000 },
      { finishedAt: hoursAgo(29), sizeBytes: 1 },
    ]);
  const state = await getServerState(idle, NOW);
  assert.deepEqual(state.backup, {
    finishedAt: hoursAgo(5).toISOString(),
    sizeBytes: 3_000_000_000,
  });
  assert.equal(state.simulation.onTime, true);
  for (const late of [
    { ...idle, waitingMs: 90_000 },
    { ...idle, lastTick: null },
    { ...idle, lastTick: { finishedAt: hoursAgo(1).toISOString(), durationMs: 5 } },
  ]) {
    assert.equal((await getServerState(late, NOW)).simulation.onTime, false);
  }
});

test('the panel reads it after a tick', async () => {
  const admin = await createTestUser({ role: 'admin' });
  userIds.push(admin.id);
  await runExclusiveWorldTick();
  const response = await app.inject({
    url: '/api/admin/server',
    headers: authHeaders(app, admin.id),
  });
  assert.equal(response.statusCode, 200, response.body);
  const { simulation, startedAt } = response.json<AdminServer>();
  assert.ok(simulation.lastTick, 'the tick was noticed');
  assert.ok(Date.parse(startedAt) <= Date.now());
});
