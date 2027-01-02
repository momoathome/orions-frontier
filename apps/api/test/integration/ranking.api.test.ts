import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import type { Ranking } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { botControllers } from '../../src/lib/db/schema/bot-controllers.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const app = await buildTestApp();
const userIds: string[] = [];
const stationIds: string[] = [];
let sectorId = '';

const setCoreLevel = (stationId: string, level: number) =>
  getDb()
    .update(stationBuildings)
    .set({ level })
    .where(
      and(eq(stationBuildings.stationId, stationId), eq(stationBuildings.buildingKey, 'core'))
    );

const setMoles = (stationId: string, amount: number) =>
  getDb()
    .update(stationSpacecrafts)
    .set({ amount })
    .where(
      and(eq(stationSpacecrafts.stationId, stationId), eq(stationSpacecrafts.spacecraftKey, 'mole'))
    );

let leaderHomeAt = { x: 0, y: 0 };

before(async () => {
  await runMigrations();
  await initDb();
  const leader = await createTestUser();
  const runnerUp = await createTestUser();
  const newcomer = await createTestUser();
  userIds.push(leader.id, runnerUp.id, newcomer.id);
  sectorId = (await createTestSector()).id;
  // Influence is summed over the leader's two stations; every station starts with 1 Mole.
  const leaderHome = await createTestStation({ userId: leader.id, sectorId });
  const leaderColony = await createTestStation({ userId: leader.id, sectorId });
  const runnerUpHome = await createTestStation({ userId: runnerUp.id, sectorId });
  leaderHomeAt = { x: leaderHome.x, y: leaderHome.y };
  stationIds.push(leaderHome.id, leaderColony.id, runnerUpHome.id);
  await setCoreLevel(leaderHome.id, 3);
  await setCoreLevel(leaderColony.id, 2);
  await setCoreLevel(runnerUpHome.id, 3);
});

after(async () => {
  await deleteTestData({ userIds, sectorIds: [sectorId] });
  await app.close();
  await closeDb();
});

const fetchRanking = async (userId: string, filter = ''): Promise<Ranking> => {
  const response = await app.inject({
    method: 'GET',
    url: `/api/world/ranking?limit=100${filter}`,
    headers: authHeaders(app, userId),
  });
  assert.equal(response.statusCode, 200);
  return response.json<Ranking>();
};

test('players are ranked server-wide by the Influence of all their stations and ships', async () => {
  const [leader = '', runnerUp = '', newcomer = ''] = userIds;

  const leaderView = await fetchRanking(leader);
  const runnerUpView = await fetchRanking(runnerUp);
  assert.ok(leaderView.me && runnerUpView.me);
  // Core upgrades 2030 + 790 resources, 2 Moles at half of 190 each.
  assert.deepEqual(leaderView.me.breakdown, {
    buildings: 28,
    research: 0,
    defense: 0,
    fleet: 2,
    total: 30,
  });
  assert.equal(leaderView.me.stationCount, 2);
  assert.equal(leaderView.me.ownerType, 'player');
  // The name jumps the map to the oldest station, not the newest colony.
  assert.deepEqual({ x: leaderView.me.x, y: leaderView.me.y }, leaderHomeAt);
  assert.equal(runnerUpView.me.influence, 21);
  assert.ok(leaderView.me.rank < runnerUpView.me.rank);

  // Lost ships only reduce the fleet share.
  await setMoles(stationIds[2] ?? '', 0);
  const afterLosses = (await fetchRanking(runnerUp)).me;
  assert.ok(afterLosses);
  assert.equal(afterLosses.breakdown.buildings, 20);
  assert.equal(afterLosses.breakdown.fleet, 0);
  assert.equal(afterLosses.influence, 20);

  // The list is ordered and the own row matches the player's place in it.
  const scores = leaderView.top.map((entry) => entry.influence);
  // Other players' breakdowns stay private.
  assert.ok(leaderView.top.every((entry) => !('breakdown' in entry)));
  assert.deepEqual(
    scores,
    [...scores].sort((a, b) => b - a)
  );
  const listed = leaderView.top.find((entry) => entry.userId === leader);
  if (listed) assert.equal(listed.rank, leaderView.me.rank);

  // A player without a station has no rank yet but still sees the board.
  const newcomerView = await fetchRanking(newcomer);
  assert.equal(newcomerView.me, null);
  assert.equal(newcomerView.totalPlayers, leaderView.totalPlayers);

  const unauthenticated = await app.inject({ method: 'GET', url: '/api/world/ranking' });
  assert.equal(unauthenticated.statusCode, 401);
});

test('players and bots are also ranked among themselves, before the list is cut', async () => {
  const [leader = '', runnerUp = ''] = userIds;
  const bot = await createTestUser({ role: 'bot' });
  userIds.push(bot.id);
  await getDb()
    .insert(botControllers)
    .values({ userId: bot.id, strength: 'strong', nextDecisionAt: new Date('2100-01-01') });
  const home = await createTestStation({ userId: bot.id, sectorId });
  await setCoreLevel(home.id, 8);
  const [all, players, bots, cut] = await Promise.all([
    fetchRanking(leader),
    fetchRanking(leader, '&owners=players'),
    fetchRanking(leader, '&owners=bots'),
    app.inject({
      method: 'GET',
      url: '/api/world/ranking?limit=1&owners=players',
      headers: authHeaders(app, leader),
    }),
  ]);
  const rankOf = (ranking: Ranking, id: string) =>
    ranking.top.find((entry) => entry.userId === id)?.rank;

  assert.ok(players.top.every((entry) => entry.ownerType === 'player'));
  assert.ok(bots.top.every((entry) => entry.ownerType === 'bot'));
  assert.equal(players.totalPlayers + bots.totalPlayers, all.totalPlayers);
  // The bot leads everyone, so without it the players move up by one at least.
  assert.ok((players.me?.rank ?? 0) < (all.me?.rank ?? 0));
  assert.equal(players.me?.rank, rankOf(players, leader));
  assert.ok((rankOf(players, leader) ?? 0) < (rankOf(players, runnerUp) ?? 0));
  assert.equal(bots.me, null);
  assert.equal(cut.json<Ranking>().top[0]?.ownerType, 'player');
});
