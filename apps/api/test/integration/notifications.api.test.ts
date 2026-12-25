import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { buildApp } from '../../src/app.js';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { pushSubscriptions } from '../../src/lib/db/schema/push-subscriptions.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { users } from '../../src/lib/db/schema/users.js';
import { usePushTransport } from '../../src/lib/push.js';
import { registerUser } from '../../src/services/auth/index.js';
import { startAttack } from '../../src/services/combat/index.js';
import { sendMessage } from '../../src/services/messages/index.js';
import { notify } from '../../src/services/notifications/index.js';
import { createTestSector, createTestStation, deleteTestData } from '../helpers/fixtures.js';

const PASSWORD = 'correct-password';
const app = await buildApp({
  jwtSecret: 'integration-test-secret',
  logger: false,
  strictResponses: true,
});
const userIds: string[] = [];
const sectorIds: string[] = [];
let pushes: { endpoint: string; payload: string; ttl: number }[] = [];
let address = 0;

before(async () => {
  process.env['VAPID_PUBLIC_KEY'] = 'public';
  process.env['VAPID_PRIVATE_KEY'] = 'private';
  await runMigrations();
  await initDb();
});
beforeEach(() => {
  pushes = [];
  usePushTransport(async ({ endpoint }, payload, { ttlSeconds }) => {
    pushes.push({ endpoint, payload, ttl: ttlSeconds });
  });
});
after(async () => {
  usePushTransport(null);
  await deleteTestData({ userIds, sectorIds });
  await app.close();
  await closeDb();
});

const newEndpoint = () => `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
async function call(method: 'PUT' | 'POST', path: string, payload: object, token?: string) {
  return app.inject({
    method,
    url: `/api${path}`,
    remoteAddress: `10.2.0.${(++address % 250) + 1}`,
    payload,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}
const subscribe = (token: string, endpoint: string, muted: string[] = []) =>
  call(
    'PUT',
    '/me/notifications/subscription',
    { endpoint, keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) }, muted },
    token
  );
async function player() {
  const suffix = randomUUID();
  const email = `push-${suffix}@example.test`;
  const { id } = await registerUser(`push-${suffix}`, email, PASSWORD);
  userIds.push(id);
  // Old enough to be attacked.
  await getDb()
    .update(users)
    .set({ createdAt: new Date(Date.now() - 48 * 3_600_000) })
    .where(eq(users.id, id));
  const login = await call('POST', '/auth/login', { email, password: PASSWORD });
  return { id, token: login.json<{ token: string }>().token };
}
async function until(done: () => boolean) {
  for (let i = 0; i < 100 && !done(); i += 1) await new Promise((r) => setTimeout(r, 20));
}
const ping = (userId: string) =>
  notify([{ userId, kind: 'research', title: 'Done', body: '', tag: 'research' }]);
const rowsOf = (userId: string) =>
  getDb().select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));

test('an attack warns the defender only, until it lands', async () => {
  const [attacker, defender] = [await player(), await player()];
  const [attackerBrowser, browser, muted] = [newEndpoint(), newEndpoint(), newEndpoint()];
  assert.equal((await subscribe(attacker.token, attackerBrowser)).statusCode, 204);
  assert.equal((await subscribe(defender.token, browser)).statusCode, 204);
  assert.equal((await subscribe(defender.token, muted, ['attack'])).statusCode, 204);
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const from = await createTestStation({ userId: attacker.id, sectorId: sector.id, x: 0 });
  const to = await createTestStation({
    userId: defender.id,
    sectorId: sector.id,
    x: 400,
    name: 'Outpost',
  });
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId: from.id, spacecraftKey: 'merlin', amount: 2 });
  const report = await startAttack({
    userId: attacker.id,
    stationId: from.id,
    targetStationId: to.id,
    fleet: { merlin: 1 },
  });
  await until(() => pushes.length > 0);
  assert.deepEqual(
    pushes.map((push) => push.endpoint),
    [browser]
  );
  const payload = JSON.parse(pushes[0]!.payload);
  assert.equal(payload.title, 'Incoming attack on Outpost');
  assert.equal(payload.at, report.arrivesAt);
  assert.deepEqual(payload.target, { view: 'station', id: to.id });
  assert.ok(!('userId' in payload) && !('ttlSeconds' in payload));
  const flight = (Date.parse(report.arrivesAt) - Date.now()) / 1_000;
  assert.ok(Number.isInteger(pushes[0]!.ttl) && Math.abs(pushes[0]!.ttl - flight) < 5);
});

test('a message names the sender but keeps the text private', async () => {
  const [sender, reader] = [await player(), await player()];
  await subscribe(reader.token, newEndpoint());
  await sendMessage(sender.id, reader.id, { body: 'top secret plan' });
  await until(() => pushes.length > 0);
  assert.equal(pushes.length, 1);
  assert.ok(!pushes[0]!.payload.includes('top secret'));
});

test('addresses outside the push services are refused', async () => {
  const { id, token } = await player();
  for (const endpoint of [
    'https://localhost/push',
    'http://fcm.googleapis.com/x',
    'https://postgres:5432',
  ]) {
    assert.equal((await subscribe(token, endpoint)).statusCode, 400, endpoint);
  }
  assert.equal((await rowsOf(id)).length, 0);
});

test('a browser follows the account that logs in, and dead addresses go', async () => {
  const [first, second] = [await player(), await player()];
  const endpoint = newEndpoint();
  await subscribe(first.token, endpoint);
  await subscribe(second.token, endpoint);
  await Promise.all([ping(first.id), ping(second.id)]);
  assert.equal(pushes.length, 1);
  assert.equal((await rowsOf(first.id)).length, 0);

  const other = await call('POST', '/me/notifications/test', { endpoint }, first.token);
  assert.equal(other.statusCode, 404);
  const own = await call('POST', '/me/notifications/test', { endpoint }, second.token);
  assert.deepEqual(own.json(), { sent: true });

  usePushTransport(async () => {
    throw Object.assign(new Error('gone'), { statusCode: 410 });
  });
  await ping(second.id);
  assert.equal((await rowsOf(second.id)).length, 0);
});

test('an account keeps its ten newest browsers', async () => {
  const { id, token } = await player();
  const endpoints = Array.from({ length: 11 }, newEndpoint);
  for (const endpoint of endpoints) await subscribe(token, endpoint);
  const kept = (await rowsOf(id)).map((row) => row.endpoint);
  assert.deepEqual(kept.sort(), endpoints.slice(1).sort());
});

test('a new password and a deleted account end notifications', async () => {
  const { id, token } = await player();
  const endpoint = newEndpoint();
  await subscribe(token, endpoint);
  const changed = await call(
    'POST',
    '/me/password',
    { currentPassword: PASSWORD, newPassword: 'another-password' },
    token
  );
  await ping(id);
  assert.equal(pushes.length, 0);
  // The browser that changed it registers again with its new login.
  await subscribe(changed.json<{ token: string }>().token, endpoint);
  await ping(id);
  assert.equal(pushes.length, 1);
  const deleted = await call(
    'POST',
    '/me/delete-account',
    { password: 'another-password' },
    changed.json<{ token: string }>().token
  );
  assert.equal(deleted.statusCode, 204);
  assert.equal((await rowsOf(id)).length, 0);
});
