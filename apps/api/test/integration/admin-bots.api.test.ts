import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type {
  AdminActionPage,
  AdminAddedBots,
  AdminBotArrivals,
  AdminBotPage,
  AdminBotSettings,
  ErrorResponse,
} from '@orions-frontier/shared';
import { eq, inArray, like } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { botControllers } from '../../src/lib/db/schema/bot-controllers.js';
import { botSettings } from '../../src/lib/db/schema/bot-settings.js';
import { combatMissions } from '../../src/lib/db/schema/combat-missions.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { spawnSlots } from '../../src/lib/db/schema/spawn-slots.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import { users } from '../../src/lib/db/schema/users.js';
import { ensureSector } from '../../src/services/map/index.js';
import { createTestStation, createTestUser, deleteTestData } from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const DEFAULTS: AdminBotSettings = {
  enabled: true,
  intervalMinutes: 720,
  nearPlayersShare: 75,
  maxBots: 100,
  mix: { weak: 60, even: 30, strong: 10 },
};
let app: Awaited<ReturnType<typeof buildTestApp>>;
let adminId = '';
let playerId = '';
let sectorId = '';
const userIds: string[] = [];

const addUser = async (role: 'player' | 'bot' | 'admin') => {
  const user = await createTestUser({ role });
  userIds.push(user.id);
  return user.id;
};
const request = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object, as = adminId) =>
  app.inject({
    method,
    url: `/api/admin${url}`,
    headers: authHeaders(app, as),
    ...(payload ? { payload } : {}),
  });
const arrivals = async () =>
  (await request('GET', '/world/bots/settings')).json<AdminBotArrivals>();
const lastEntry = async () =>
  (await request('GET', '/actions?limit=1')).json<AdminActionPage>().actions[0]!;
const messageOf = (response: Awaited<ReturnType<typeof request>>) =>
  response.json<ErrorResponse>().error.message;
const slotsIn = () => getDb().select().from(spawnSlots).where(eq(spawnSlots.sectorId, sectorId));
const arrivedBots = () =>
  getDb()
    .select({ id: users.id, stationId: stations.id, name: users.username })
    .from(users)
    .innerJoin(stations, eq(stations.userId, users.id))
    .where(like(users.email, 'orion-arrival-%'));

before(async () => {
  await runMigrations();
  await initDb();
  app = await buildTestApp();
  await app.ready();
  adminId = await addUser('admin');
  playerId = await addUser('player');
  sectorId = await getDb().transaction((tx) => ensureSector(tx, 440, 440));
});
after(async () => {
  await deleteTestData({
    userIds: [...userIds, ...(await arrivedBots()).map((bot) => bot.id)],
    sectorIds: [sectorId],
  });
  await app.close();
  await closeDb();
});

test('players reach none of the bot controls', async () => {
  const id = randomUUID();
  for (const response of [
    await request('GET', '/world/bots/settings', undefined, playerId),
    await request('PUT', '/world/bots/settings', DEFAULTS, playerId),
    await request('GET', '/world/bots/slots', undefined, playerId),
    await request('POST', '/world/bots', { count: 1, place: 'anywhere' }, playerId),
    await request('POST', `/world/bots/${id}/actions`, { action: 'remove_bot' }, playerId),
  ]) {
    assert.equal(response.statusCode, 403, response.body);
  }
});

test('settings are checked, saved and logged with old and new values', async () => {
  const save = (change: Partial<AdminBotSettings>) =>
    request('PUT', '/world/bots/settings', { ...DEFAULTS, ...change });
  for (const wrong of [
    { intervalMinutes: 59 },
    { maxBots: 501 },
    { nearPlayersShare: 101 },
    { mix: { weak: 60, even: 30, strong: 20 } },
  ]) {
    assert.equal((await save(wrong)).statusCode, 400, JSON.stringify(wrong));
  }
  await getDb()
    .update(botSettings)
    .set({ nextArrivalAt: new Date(0) });
  assert.equal((await save({ maxBots: 40 })).statusCode, 204);
  const kept = await arrivals();
  assert.equal(kept.settings.maxBots, 40);
  assert.equal(kept.nextArrivalAt, new Date(0).toISOString(), 'the clock runs on');
  const entry = await lastEntry();
  assert.equal(entry.action, 'bot_settings');
  assert.deepEqual(entry.change, [{ field: 'max_bots', from: 100, to: 40 }]);

  // A new interval counts from now.
  assert.equal((await save({ intervalMinutes: 60 })).statusCode, 204);
  const wait = Date.parse((await arrivals()).nextArrivalAt!) - Date.now();
  assert.ok(wait > 50 * 60_000 && wait <= 60 * 60_000, `${wait} ms`);
  assert.equal((await save({ enabled: false })).statusCode, 204);
  assert.equal((await arrivals()).nextArrivalAt, null);
  assert.equal((await save({})).statusCode, 204);
});

test('bots added at once leave two slots free; a chosen slot may be one of them', async () => {
  const home = await createTestStation({ userId: playerId, sectorId });
  const slots = await slotsIn();
  const [first] = slots;
  await getDb().update(stations).set({ x: first!.x, y: first!.y }).where(eq(stations.id, home.id));
  await getDb().update(spawnSlots).set({ stationId: home.id }).where(eq(spawnSlots.id, first!.id));

  const add = (body: object) => request('POST', '/world/bots', body);
  const many = await add({ count: 20, strength: 'even', place: 'near_players' });
  assert.equal(many.statusCode, 201, many.body);
  assert.equal(many.json<AdminAddedBots>().added, slots.length - 3);
  const free = (await slotsIn()).filter((slot) => !slot.stationId);
  assert.equal(free.length, 2);
  assert.deepEqual((await lastEntry()).change, [
    { field: 'bots', from: null, to: slots.length - 3 },
  ]);

  const state = await arrivals();
  const near = state.reach.fewest.find((station) => station.id === home.id)!;
  assert.ok(near.bots > 0 && near.bots <= slots.length - 3);
  assert.equal(state.slotsForBots, 0);
  const refused = await add({ count: 1, place: 'anywhere' });
  assert.match(messageOf(refused), /no free slot/);

  const chosen = { place: { slotId: free[0]!.id }, profile: 'warlord', strength: 'strong' };
  assert.equal((await add({ count: 2, ...chosen })).statusCode, 400, 'one slot, one bot');
  assert.equal((await add({ count: 1, ...chosen })).statusCode, 201);
  const page = (
    await request('GET', '/world/bots?profile=warlord&strength=strong')
  ).json<AdminBotPage>();
  assert.ok(page.bots.some((bot) => bot.stations[0]?.x === free[0]!.x));
  assert.equal(page.total, page.bots.length);
  assert.ok(page.bots.every((bot) => bot.strength === 'strong'));
});

test('strength and profile of a bot change, and a removed one frees its slot', async () => {
  const db = getDb();
  const [bot, other] = await arrivedBots();
  const act = (body: object, id = bot!.id) => request('POST', `/world/bots/${id}/actions`, body);
  const controller = async () =>
    (await db.select().from(botControllers).where(eq(botControllers.userId, bot!.id)))[0];

  await db
    .update(botControllers)
    .set({ profile: 'pioneer', strength: 'even', categoryWeights: { economy: 2 } })
    .where(eq(botControllers.userId, bot!.id));
  assert.equal((await act({ action: 'bot_strength', strength: 'weak' })).statusCode, 204);
  assert.deepEqual((await lastEntry()).change, [{ field: 'strength', from: 'even', to: 'weak' }]);
  assert.match(messageOf(await act({ action: 'bot_strength', strength: 'weak' })), /already/);
  assert.equal((await act({ action: 'bot_profile', profile: 'warlord' })).statusCode, 204);
  assert.partialDeepStrictEqual(await controller(), {
    strength: 'weak',
    profile: 'warlord',
    categoryWeights: null,
  });

  // Not while an attack on it is under way.
  const [ship] = await db
    .select()
    .from(stationSpacecrafts)
    .where(eq(stationSpacecrafts.stationId, other!.stationId));
  const [trip] = await db
    .insert(spacecraftTrips)
    .values({
      stationSpacecraftId: ship!.id,
      groupSize: 1,
      fromType: 'station',
      fromId: other!.stationId,
      toType: 'station',
      toId: bot!.stationId,
      departedAt: new Date(),
      arrivesAt: new Date(Date.now() + 3_600_000),
      purpose: 'combat',
    })
    .returning();
  const [attack] = await db
    .insert(combatMissions)
    .values({
      userId: other!.id,
      attackerStationId: other!.stationId,
      defenderStationId: bot!.stationId,
      outboundTripId: trip!.id,
      attackerFleet: { merlin: 1 },
      attackerAmount: 1,
    })
    .returning();
  assert.match(messageOf(await act({ action: 'remove_bot' })), /attack/);
  await db.delete(combatMissions).where(eq(combatMissions.id, attack!.id));
  await db.delete(spacecraftTrips).where(eq(spacecraftTrips.id, trip!.id));

  assert.equal((await act({ action: 'remove_bot' })).statusCode, 204);
  const entry = await lastEntry();
  assert.equal(entry.action, 'remove_bot');
  assert.equal(entry.previousName, bot!.name);
  assert.equal(await controller(), undefined);
  assert.equal(
    (await db.select().from(spawnSlots).where(eq(spawnSlots.stationId, bot!.stationId))).length,
    0
  );
  userIds.push(bot!.id);
  assert.equal((await act({ action: 'remove_bot' })).statusCode, 404, 'only once');
  assert.equal((await act({ action: 'remove_bot' }, playerId)).statusCode, 404, 'no player');
  const left = await db
    .select({ id: stations.id })
    .from(stations)
    .where(inArray(stations.userId, [playerId]));
  assert.equal(left.length, 1);
});
