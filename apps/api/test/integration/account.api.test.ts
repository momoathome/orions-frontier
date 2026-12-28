import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { after, before, beforeEach, test } from 'node:test';
import { eq, inArray, or } from 'drizzle-orm';
import { WebSocket } from 'ws';
import { buildApp } from '../../src/app.js';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { stationGarrisons } from '../../src/lib/db/schema/combat-missions.js';
import { directMessages } from '../../src/lib/db/schema/direct-messages.js';
import { logbookEntries } from '../../src/lib/db/schema/logbook-entries.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import { users } from '../../src/lib/db/schema/users.js';
import { worldMissions } from '../../src/lib/db/schema/world-missions.js';
import {
  acceptRequest,
  applyToAlliance,
  createAlliance,
  getAlliance,
  getMyAlliance,
} from '../../src/services/alliance/index.js';
import { registerUser } from '../../src/services/auth/index.js';
import {
  getUserCombatReports,
  returnOrphanedGarrisons,
  startAttack,
  startSupport,
} from '../../src/services/combat/index.js';
import { sendMessage } from '../../src/services/messages/index.js';
import { settleTripArrival } from '../../src/services/transport/index.js';
import { createRealtimeExecutionContext } from '../../src/lib/game-execution-context.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
} from '../helpers/fixtures.js';

const PASSWORD = 'correct-password';
const app = await buildApp({
  jwtSecret: 'integration-test-secret',
  logger: false,
  strictResponses: true,
});
const userIds: string[] = [];
const sectorIds: string[] = [];
const oldDate = new Date(Date.now() - 48 * 60 * 60 * 1_000);
let address = 0;
let remoteAddress = '';
let url = '';

before(async () => {
  await runMigrations();
  await initDb();
  url = (await app.listen({ port: 0, host: '127.0.0.1' })).replace('http://', 'ws://');
});
// Every test calls from its own address, so none spends another one's rate limit.
beforeEach(() => {
  remoteAddress = `10.1.0.${++address}`;
});
after(async () => {
  await deleteTestData({ userIds, sectorIds });
  await app.close();
  await closeDb();
});

const post = (path: string, payload: object, token?: string) =>
  app.inject({
    method: 'POST',
    url: `/api${path}`,
    remoteAddress,
    payload,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
const me = async (token: string) =>
  (
    await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${token}` },
    })
  ).statusCode;

async function register() {
  const suffix = randomUUID();
  const email = `account-${suffix}@example.test`;
  const user = await registerUser(`account-${suffix}`, email, PASSWORD);
  userIds.push(user.id);
  const login = await post('/auth/login', { email, password: PASSWORD });
  const { token } = login.json<{ token: string }>();
  return { id: user.id, email, username: user.username, token };
}

async function socketAnswer(token: string): Promise<string | number> {
  const socket = new WebSocket(url);
  await once(socket, 'open');
  const answer = Promise.race([
    once(socket, 'message').then(([raw]): string => JSON.parse(String(raw)).type),
    once(socket, 'close').then(([code]): number => code),
  ]);
  socket.send(JSON.stringify({ type: 'authenticate', payload: { token } }));
  const result = await answer;
  socket.close();
  return result;
}

test('a new password ends every other session but keeps this one', async () => {
  const user = await register();
  // Tokens from before the version existed count as version 0.
  const legacy = app.jwt.sign({ userId: user.id, role: 'player' });
  assert.equal(await me(legacy), 200);
  assert.equal(await socketAnswer(user.token), 'authenticated');

  const wrong = await post(
    '/me/password',
    { currentPassword: 'wrong-password', newPassword: 'a-new-password' },
    user.token
  );
  assert.equal(wrong.statusCode, 401);
  const changed = await post(
    '/me/password',
    { currentPassword: PASSWORD, newPassword: 'a-new-password' },
    user.token
  );
  assert.equal(changed.statusCode, 200);
  assert.equal(await me(changed.json().token), 200);
  assert.equal(await me(user.token), 401);
  assert.equal(await me(legacy), 401);
  assert.equal(await socketAnswer(user.token), 4401);
  const login = (password: string) => post('/auth/login', { email: user.email, password });
  assert.equal((await login(PASSWORD)).statusCode, 401);
  assert.equal((await login('a-new-password')).statusCode, 200);
});

test('a reset link works once, never as a login, and unknown emails get the same answer', async () => {
  const user = await register();
  const [known, unknown] = await Promise.all([
    post('/auth/forgot-password', { email: user.email }),
    post('/auth/forgot-password', { email: `nobody-${randomUUID()}@example.test` }),
  ]);
  assert.equal(known.statusCode, 204);
  assert.equal(unknown.statusCode, 204);
  assert.equal(known.body, unknown.body);

  const payload = { userId: user.id, role: 'player' as const, tokenVersion: 0 };
  const link = app.jwt.sign(payload, { key: app.resetTokenKey, expiresIn: '30m' });
  assert.equal(await me(link), 401);
  const reset = (token: string, newPassword: string) =>
    post('/auth/reset-password', { token, newPassword });
  assert.equal((await reset(user.token, 'from-login-token')).statusCode, 400);
  const hourOld = { ...payload, iat: Math.floor(Date.now() / 1_000) - 3_600 };
  const expired = app.jwt.sign(hourOld, { key: app.resetTokenKey, expiresIn: '30m' });
  assert.equal((await reset(expired, 'from-expired-link')).statusCode, 400);

  const race = await Promise.all([reset(link, 'first-password'), reset(link, 'second-password')]);
  assert.deepEqual(race.map((response) => response.statusCode).sort(), [204, 400]);
  assert.equal(await me(user.token), 401);
});

test('deleting an account removes the player but not what others need', async () => {
  const user = await register();
  await getDb().update(users).set({ createdAt: oldDate }).where(eq(users.id, user.id));
  const [enemy, ally] = await Promise.all([
    createTestUser({ createdAt: oldDate }),
    createTestUser({ createdAt: oldDate }),
  ]);
  userIds.push(enemy.id, ally.id);
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const place = (userId: string, x: number) =>
    createTestStation({ userId, sectorId: sector.id, x, name: `At ${x}` });
  const [home, second, enemyStation, allyStation] = await Promise.all([
    place(user.id, 0),
    place(user.id, 2),
    place(enemy.id, 4),
    place(ally.id, 6),
  ]);
  await getDb()
    .insert(stationSpacecrafts)
    .values(
      [home, enemyStation, allyStation].map(({ id }) => ({
        stationId: id,
        spacecraftKey: 'merlin',
        amount: 10,
      }))
    );

  // A founder with one member, whose fleet guards the founder's station.
  const tag = `D${Math.random().toString(36).slice(2, 6)}`;
  const alliance = (await createAlliance(user.id, { tag, name: `Alliance ${tag}` })).alliance!;
  await applyToAlliance(ally.id, alliance.id, '');
  const request = (await getMyAlliance(user.id)).requests.find((r) => r.userId === ally.id)!;
  await acceptRequest(user.id, request.id);
  await startSupport({
    userId: ally.id,
    stationId: allyStation.id,
    targetStationId: home.id,
    fleet: { merlin: 2 },
  });
  const tripsOf = (stationIds: string[]) =>
    getDb()
      .select()
      .from(spacecraftTrips)
      .where(
        or(inArray(spacecraftTrips.fromId, stationIds), inArray(spacecraftTrips.toId, stationIds))
      );
  const [support] = await tripsOf([home.id]);
  await settleTripArrival(support!);

  // One finished attack, one still flying out and one of the enemy on its way.
  const attack = () =>
    startAttack({
      userId: user.id,
      stationId: home.id,
      targetStationId: enemyStation.id,
      fleet: { merlin: 2 },
    });
  const finished = await attack();
  const [outbound] = (await tripsOf([enemyStation.id])).filter((t) => t.purpose === 'combat');
  await settleTripArrival(outbound!);
  await attack();
  const incoming = await startAttack({
    userId: enemy.id,
    stationId: enemyStation.id,
    targetStationId: home.id,
    fleet: { merlin: 2 },
  });
  await sendMessage(user.id, ally.id, { body: 'hello' });
  // A settler on its way must not found a station for the deleted account.
  await getDb().insert(worldMissions).values({
    userId: user.id,
    originStationId: second.id,
    spacecraftKey: 'nomad',
    missionType: 'colonization',
    targetSectorX: 0,
    targetSectorY: 0,
    departedAt: new Date(),
    arrivesAt: new Date(),
  });

  assert.equal(
    (await post('/me/delete-account', { password: 'wrong-password' }, user.token)).statusCode,
    401
  );
  const results = await Promise.all(
    [1, 2].map(() => post('/me/delete-account', { password: PASSWORD }, user.token))
  );
  // The second request finds the account gone, whichever check notices first.
  assert.equal(results.filter((r) => r.statusCode === 204).length, 1);
  assert.ok(results.every((r) => [204, 400, 401].includes(r.statusCode)));

  const [row] = await getDb().select().from(users).where(eq(users.id, user.id));
  assert.equal(row?.status, 'inactive');
  assert.ok(!JSON.stringify(row).includes(user.username), 'name and email are gone');
  assert.equal(await me(user.token), 401);
  assert.equal(
    (await post('/auth/login', { email: user.email, password: PASSWORD })).statusCode,
    401
  );
  const left = await getDb().select().from(stations).where(eq(stations.userId, user.id));
  assert.equal(left.length, 2);
  assert.ok(left.every((s) => s.destroyedAt && s.name === 'Abandoned station'));
  assert.equal(
    (await getDb().select().from(worldMissions).where(eq(worldMissions.userId, user.id))).length,
    0
  );
  assert.equal(
    (await getDb().select().from(logbookEntries).where(eq(logbookEntries.userId, user.id))).length,
    0
  );
  assert.equal(
    (await getDb().select().from(directMessages).where(eq(directMessages.recipientId, ally.id)))
      .length,
    0
  );

  const members = (await getAlliance(alliance.id)).members;
  assert.deepEqual(
    members.map((m) => [m.userId, m.role]),
    [[ally.id, 'founder']]
  );

  // The enemy keeps the report, without the name.
  const report = (await getUserCombatReports(enemy.id)).find((r) => r.id === finished.id);
  assert.ok(report);
  assert.ok(!JSON.stringify(report).includes(user.username));

  // The ally's fleet flies home and the enemy's attack finds nothing and turns around.
  await returnOrphanedGarrisons(createRealtimeExecutionContext());
  const settleAll = async (ids: string[]) => {
    for (const trip of await tripsOf(ids)) {
      if (trip.status === 'traveling') await settleTripArrival(trip);
    }
  };
  await settleAll([home.id, second.id]);
  await settleAll([allyStation.id, enemyStation.id]);
  assert.equal(
    (await getDb().select().from(stationGarrisons).where(eq(stationGarrisons.ownerUserId, ally.id)))
      .length,
    0
  );
  const turned = (await getUserCombatReports(enemy.id)).find((r) => r.id === incoming.id);
  assert.equal(turned?.winner, null);
  for (const stationId of [allyStation.id, enemyStation.id]) {
    const fleet = await getDb()
      .select()
      .from(stationSpacecrafts)
      .where(eq(stationSpacecrafts.stationId, stationId));
    assert.ok(fleet.every((ships) => ships.lockedAmount === 0));
  }
});

test('names and emails of deleted accounts cannot be registered', async () => {
  const payload = { username: randomUUID(), email: `${randomUUID()}@x.test`, password: PASSWORD };
  for (const reserved of [
    { username: 'deleted commander 1234' },
    { email: `${randomUUID()}@Deleted.invalid` },
  ]) {
    const response = await post('/auth/register', { ...payload, ...reserved });
    assert.equal(response.statusCode, 400);
  }
});

test('browser errors are accepted without a login, but only in small bodies', async () => {
  const report = { message: 'boom', path: '/map', release: 'dev' };
  assert.equal((await post('/client-errors', report)).statusCode, 204);
  const long = { ...report, stack: 'x'.repeat(4_001) };
  assert.equal((await post('/client-errors', long)).statusCode, 400);
  assert.equal(
    (await post('/client-errors', { ...report, stack: 'x'.repeat(20_000) })).statusCode,
    413
  );
});
