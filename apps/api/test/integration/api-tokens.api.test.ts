import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import {
  API_TOKEN_LIMIT,
  API_TOKEN_PREFIX,
  type ApiToken,
  type CreatedApiToken,
  type ErrorResponse,
  type LogbookEntry,
  type Station,
} from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { apiTokens } from '../../src/lib/db/schema/api-tokens.js';
import { users } from '../../src/lib/db/schema/users.js';
import {
  acceptRelation,
  createAlliance,
  createAlliancePost,
  endRelation,
  listAllianceRelations,
  proposeRelation,
} from '../../src/services/alliance/index.js';
import { registerUser } from '../../src/services/auth/index.js';
import { createTestSector, createTestStation, deleteTestData } from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const PASSWORD = 'correct-password';
const app = await buildTestApp();
const userIds: string[] = [];
const sectorIds: string[] = [];
let address = 0;

before(async () => {
  await runMigrations();
  await initDb();
});
after(async () => {
  await deleteTestData({ userIds, sectorIds });
  await app.close();
  await closeDb();
});

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

/** A player with a station; every call comes from an own address, so no login limit interferes. */
async function player() {
  const suffix = randomUUID();
  const user = await registerUser(`tool-${suffix}`, `tool-${suffix}@example.test`, PASSWORD);
  userIds.push(user.id);
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const station = await createTestStation({ userId: user.id, sectorId: sector.id });
  const headers = authHeaders(app, user.id);
  const create = (password = PASSWORD) =>
    app.inject({
      method: 'POST',
      url: '/api/me/api-tokens',
      remoteAddress: `10.2.0.${++address}`,
      headers,
      payload: { name: 'My tool', password },
    });
  return { id: user.id, station: station.id, headers, create };
}
const get = (url: string, headers: Record<string, string>) => app.inject({ url, headers });
const code = (response: Awaited<ReturnType<typeof get>>) =>
  response.json<ErrorResponse>().error.code;

test('a token reads its own account only and nothing private', async () => {
  const [owner, other] = await Promise.all([player(), player()]);
  assert.equal((await owner.create('wrong-password')).statusCode, 401);
  const created = await owner.create();
  assert.equal(created.statusCode, 201);
  const { token, id } = created.json<CreatedApiToken>();
  const tool = bearer(token);

  const [row] = await getDb().select().from(apiTokens).where(eq(apiTokens.id, id));
  assert.ok(row && !JSON.stringify(row).includes(token), 'only the hash is stored');
  const list = await get('/api/me/api-tokens', owner.headers);
  assert.deepEqual(
    list.json<ApiToken[]>().map((shown) => shown.id),
    [id]
  );
  assert.ok(!list.body.includes(token), 'the token is shown once');

  const stations = await get('/api/stations', tool);
  assert.deepEqual(
    stations.json<Station[]>().map((station) => station.id),
    [owner.station]
  );
  assert.equal(stations.headers['x-ratelimit-limit'], '120');
  assert.equal((await get(`/api/stations/${owner.station}/buildings`, tool)).statusCode, 200);
  assert.equal((await get(`/api/stations/${other.station}/buildings`, tool)).statusCode, 404);

  for (const url of [
    '/api/auth/me',
    '/api/me/conversations',
    '/api/me/blocks',
    '/api/me/alliance',
    '/api/me/api-tokens',
  ]) {
    const response = await get(url, tool);
    assert.equal(response.statusCode, 403, url);
    assert.equal(code(response), 'FORBIDDEN', url);
  }
  const write = await app.inject({
    method: 'POST',
    url: `/api/stations/${owner.station}/buildings/core/upgrade`,
    headers: tool,
  });
  assert.equal(write.statusCode, 403);

  const revoke = (headers: Record<string, string>) =>
    app.inject({ method: 'DELETE', url: `/api/me/api-tokens/${id}`, headers });
  assert.equal((await revoke(other.headers)).statusCode, 404);
  assert.equal((await get('/api/stations', tool)).statusCode, 200);
  assert.equal((await revoke(owner.headers)).statusCode, 204);
  assert.equal((await get('/api/stations', tool)).statusCode, 401);
});

test('a circular reaches the logbook of a tool without its text', async () => {
  const owner = await player();
  const { token } = (await owner.create()).json<CreatedApiToken>();
  const tag = `T${Math.random().toString(36).slice(2, 6)}`;
  const { alliance } = await createAlliance(owner.id, { tag, name: `Alliance ${tag}` });
  await createAlliancePost(owner.id, alliance!.id, { body: 'secret plan', circular: true });

  const inGame = await get('/api/me/logbook', owner.headers);
  assert.ok(inGame.body.includes('secret plan'));
  const viaTool = await get('/api/me/logbook', bearer(token));
  assert.ok(!viaTool.body.includes('secret plan'));
  assert.equal(
    viaTool.json<LogbookEntry[]>().length,
    inGame.json<LogbookEntry[]>().length,
    'the entry itself stays'
  );
});

test('a tool learns of a pact once it is active, not of offers', async () => {
  const [owner, other] = await Promise.all([player(), player()]);
  const { token } = (await other.create()).json<CreatedApiToken>();
  const found = async (userId: string) => {
    const tag = `T${Math.random().toString(36).slice(2, 6)}`;
    const { alliance } = await createAlliance(userId, { tag, name: `Alliance ${tag}` });
    assert.ok(alliance);
    return alliance.id;
  };
  const own = await found(owner.id);
  const target = await found(other.id);
  const offer = async () => {
    await proposeRelation(owner.id, own, { targetAllianceId: target, kind: 'nap' });
    const [relation] = await listAllianceRelations(other.id, target);
    assert.ok(relation);
    return relation.id;
  };
  await endRelation(other.id, target, await offer());
  const accepted = await offer();
  await acceptRelation(other.id, target, accepted);
  await endRelation(other.id, target, accepted);

  const relations = async (headers: Record<string, string>) =>
    (await get('/api/me/logbook', headers))
      .json<LogbookEntry[]>()
      .filter((entry) => !entry.summary.startsWith('You founded'));
  const inGame = await relations(other.headers);
  assert.equal(inGame.length, 5);
  assert.ok(inGame.every((entry) => entry.data && !entry.summary.includes('Diplomatic offer')));

  const viaTool = await relations(bearer(token));
  assert.equal(viaTool.length, 5, 'the entries themselves stay');
  const [hidden, shown] = [true, false].map((offered) =>
    viaTool.filter((entry) => (entry.summary === 'Diplomatic offer') === offered)
  );
  assert.equal(hidden?.length, 3, 'two offers and the declined one');
  assert.ok(hidden.every((entry) => entry.data === null));
  assert.equal(shown?.length, 2);
  assert.ok(shown.every((entry) => / (entered|ended) /.test(entry.summary) && entry.data));
});

test('parallel requests stay within the limit of tokens', async () => {
  const owner = await player();
  const results = await Promise.all(
    Array.from({ length: API_TOKEN_LIMIT + 2 }, () => owner.create())
  );
  assert.equal(results.filter((r) => r.statusCode === 201).length, API_TOKEN_LIMIT);
  assert.equal(results.filter((r) => r.statusCode === 400).length, 2);
});

test('tokens end with their year, a new password and the account', async () => {
  const owner = await player();
  const post = (url: string, headers: Record<string, string>, payload: object) =>
    app.inject({ method: 'POST', url, headers, payload, remoteAddress: `10.2.0.${++address}` });
  const works = async (token: string) => {
    const { statusCode } = await get('/api/stations', bearer(token));
    assert.ok([200, 401].includes(statusCode));
    return statusCode === 200;
  };

  const old = (await owner.create()).json<CreatedApiToken>();
  assert.equal(await works(old.token), true);
  await getDb()
    .update(apiTokens)
    .set({ expiresAt: new Date(Date.now() - 1_000) })
    .where(eq(apiTokens.id, old.id));
  assert.equal(await works(old.token), false);

  const before = (await owner.create()).json<CreatedApiToken>();
  assert.equal(await works(before.token), true);
  const changed = await post('/api/me/password', owner.headers, {
    currentPassword: PASSWORD,
    newPassword: 'a-new-password',
  });
  assert.equal(changed.statusCode, 200);
  assert.equal(await works(before.token), false);

  const session = bearer(changed.json<{ token: string }>().token);
  const last = (
    await post('/api/me/api-tokens', session, { name: 'New', password: 'a-new-password' })
  ).json<CreatedApiToken>();
  assert.equal(await works(last.token), true);
  const deleted = await post('/api/me/delete-account', session, { password: 'a-new-password' });
  assert.equal(deleted.statusCode, 204);
  assert.equal(await works(last.token), false);
  const left = await getDb().select().from(apiTokens).where(eq(apiTokens.userId, owner.id));
  assert.deepEqual(left, []);
});

test('the request limit counts per account, not per token, address or route', async () => {
  const owner = await player();
  const tokens = [await owner.create(), await owner.create()].map(
    (response) => response.json<CreatedApiToken>().token
  );
  const call = (index: number) =>
    app.inject({
      url: index % 3 === 0 ? '/api/stations' : '/api/alliances',
      headers: bearer(tokens[index % 2]!),
      remoteAddress: `10.3.0.${index + 1}`,
    });
  const results = await Promise.all(Array.from({ length: 121 }, (_, index) => call(index)));
  assert.equal(results.filter((r) => r.statusCode === 200).length, 120);
  const limited = results.find((r) => r.statusCode === 429);
  assert.ok(limited);
  assert.equal(code(limited), 'RATE_LIMITED');
  // The game itself goes on.
  assert.equal((await get('/api/stations', owner.headers)).statusCode, 200);

  // A tool that keeps polling does not make the player look active.
  const [user] = await getDb().select().from(users).where(eq(users.id, owner.id));
  assert.ok(user?.lastSeenAt, 'the login counts');
  await getDb().update(users).set({ lastSeenAt: null }).where(eq(users.id, owner.id));
  await call(0);
  const [polled] = await getDb().select().from(users).where(eq(users.id, owner.id));
  assert.equal(polled?.lastSeenAt, null);
});

test('made-up tokens are limited per address, before the database looks them up', async () => {
  const owner = await player();
  const { token } = (await owner.create()).json<CreatedApiToken>();
  const call = (value: string, remoteAddress: string) =>
    app.inject({ url: '/api/stations', headers: bearer(value), remoteAddress });
  const madeUp = await Promise.all(
    Array.from({ length: 1_000 }, (_, index) => call(`${API_TOKEN_PREFIX}${index}`, '10.4.0.1'))
  );
  assert.ok(madeUp.every((r) => r.statusCode === 401));
  const limited = await call(`${API_TOKEN_PREFIX}one-more`, '10.4.0.1');
  assert.equal(limited.statusCode, 429);
  assert.equal(code(limited), 'RATE_LIMITED');
  assert.ok(Number(limited.headers['retry-after']) > 0);

  // No lookup any more, so even a real token is turned away there; elsewhere it works.
  assert.equal((await call(token, '10.4.0.1')).statusCode, 429);
  assert.equal((await call(token, '10.4.0.2')).statusCode, 200);
});
