import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import { coarseIntegrity } from '@orions-frontier/game-config';
import type { LogbookEntry } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { logbookEntries } from '../../src/lib/db/schema/logbook-entries.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { runWorldTick } from '../../src/services/simulation/simulation.js';
import { recordLogbookEvents } from '../../src/services/logbook/logbook.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const app = await buildTestApp();
const userIds: string[] = [];
let sectorId = '';
let stationId = '';

before(async () => {
  await runMigrations();
  await initDb();
  const owner = await createTestUser();
  const stranger = await createTestUser();
  userIds.push(owner.id, stranger.id);
  sectorId = (await createTestSector()).id;
  stationId = (await createTestStation({ userId: owner.id, sectorId })).id;
});

after(async () => {
  await deleteTestData({ userIds, sectorIds: [sectorId] });
  await app.close();
  await closeDb();
});

test('a completed upgrade is logged once and only for its owner', async () => {
  const [owner = '', stranger = ''] = userIds;
  const completedAt = new Date(Date.now() - 1_000);
  await getDb()
    .update(stationBuildings)
    .set({ upgradeEndsAt: completedAt, upgradePaidCost: [] })
    .where(
      and(eq(stationBuildings.stationId, stationId), eq(stationBuildings.buildingKey, 'warehouse'))
    );

  const drained = await runWorldTick(new Date());
  await runWorldTick(new Date());
  await recordLogbookEvents(drained.events);

  const response = await app.inject({
    method: 'GET',
    url: '/api/me/logbook',
    headers: authHeaders(app, owner),
  });
  assert.equal(response.statusCode, 200);
  const entries = response.json<LogbookEntry[]>();
  assert.equal(entries.length, 1);
  const [entry] = entries;
  assert.ok(entry);
  assert.equal(entry.type, 'building_completed');
  assert.equal(entry.stationId, stationId);
  assert.match(entry.summary, /Warehouse upgraded to level \d+/);
  assert.equal(entry.occurredAt, completedAt.toISOString());
  assert.ok(entry.data);
  assert.equal(entry.data.buildingKey, 'warehouse');
  assert.ok(entry.summary.endsWith(` ${entry.data.newLevel}`));

  const foreign = await app.inject({
    method: 'GET',
    url: '/api/me/logbook',
    headers: authHeaders(app, stranger),
  });
  assert.deepEqual(foreign.json(), []);

  const unauthenticated = await app.inject({ method: 'GET', url: '/api/me/logbook' });
  assert.equal(unauthenticated.statusCode, 401);
});

test('a combat entry tells the attacker the integrity only after a hit, in coarse steps', async () => {
  const [defender = '', attacker = ''] = userIds;
  const [missionId, repelledId] = [crypto.randomUUID(), crypto.randomUUID()];
  const event = {
    type: 'combat_resolved' as const,
    eventId: `combat_resolved:${missionId}:complete`,
    occurredAt: new Date(),
    userId: attacker,
    stationId: null,
    missionId,
    defenderStationId: stationId,
    defenderUserId: defender,
    winner: 'attacker' as const,
    attackerAmount: 10,
    attackerLosses: 2,
    defenderLosses: 3,
    integrityDamage: 17,
    defenderIntegrity: 83,
    payback: false,
    stationDestroyed: false,
    bombTarget: 'dock' as const,
    levelsLost: { dock: { from: 8, to: 5 } },
    bombersShotDown: 2,
    leftoverDamage: 0,
    targetVisibilityVerified: true as const,
  };
  await recordLogbookEvents([
    event,
    {
      ...event,
      eventId: `combat_resolved:${repelledId}:complete`,
      missionId: repelledId,
      winner: 'defender',
      integrityDamage: 0,
      levelsLost: null,
      bombersShotDown: 0,
    },
  ]);
  const latest = async (userId: string, combatId = missionId) => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/me/logbook',
      headers: authHeaders(app, userId),
    });
    const entry = response.json<LogbookEntry[]>().find((e) => e.combatId === combatId);
    assert.ok(entry?.type === 'combat_resolved' || entry?.type === 'combat_defended');
    return entry;
  };
  const seen = await latest(attacker);
  assert.equal(seen.data?.winner, 'attacker');
  assert.equal(seen.data.defenderIntegrity, coarseIntegrity(83));
  assert.equal(seen.data.integrityDamage, null);
  assert.match(seen.summary, /Point Defense shot down 2 bombers\. Dock lost 3 levels\./);
  assert.match(seen.summary, /Integrity at most 100%\./);
  const own = await latest(defender);
  assert.equal(own.data?.defenderIntegrity, 83);
  assert.match(own.summary, /shot down 2 bombers\..*Integrity -17 to 83%\./);

  const repelled = (await latest(attacker, repelledId)).data;
  assert.ok(repelled);
  assert.equal(repelled.defenderIntegrity, null, 'without a hit the attacker learns nothing');
  assert.equal((await latest(defender, repelledId)).data?.defenderIntegrity, 83);
});

test('entries from before the data column, or with outdated data, stay readable', async () => {
  const [, reader = ''] = userIds;
  const base = { userId: reader, type: 'research_completed' as const, occurredAt: new Date(0) };
  await getDb()
    .insert(logbookEntries)
    .values([
      { ...base, eventId: 'old', summary: 'Old entry' },
      { ...base, eventId: 'outdated', summary: 'Outdated entry', data: { chapter: 1 } },
    ]);
  const response = await app.inject({
    method: 'GET',
    url: '/api/me/logbook',
    headers: authHeaders(app, reader),
  });
  assert.equal(response.statusCode, 200);
  const old = response.json<LogbookEntry[]>().filter((e) => e.type === 'research_completed');
  assert.deepEqual(
    old.map((e) => [e.summary, e.data]),
    [
      ['Outdated entry', null],
      ['Old entry', null],
    ]
  );
});
