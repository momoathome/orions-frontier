import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer, type Server } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import {
  ErrorCode,
  type AdminActionRequest,
  type AdminPlayerAccount,
  type AdminPlayerPage,
  type ErrorResponse,
} from '@orions-frontier/shared';
import { eq } from 'drizzle-orm';
import { pino } from 'pino';
import { WebSocket } from 'ws';
import { buildApp } from '../../src/app.js';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { adminActions } from '../../src/lib/db/schema/admin-actions.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { users } from '../../src/lib/db/schema/users.js';
import { logger } from '../../src/lib/logger.js';
import { deleteAccount } from '../../src/services/account/index.js';
import { applyAdminAction, createApiToken, registerUser } from '../../src/services/auth/index.js';
import { runWorldTick } from '../../src/services/simulation/index.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
} from '../helpers/fixtures.js';

const PASSWORD = 'correct-password';
const REASON = 'Because of a test';
const app = await buildApp({ jwtSecret: 'integration-test-secret', strictResponses: true });
const userIds: string[] = [];
const sectorIds: string[] = [];
/** Everything the server logged. */
let log = '';
/** Every mail as the server of the test received it. */
const mails: string[] = [];
let smtp: Server;
let socketUrl = '';
let adminId = '';
let adminHeaders: Record<string, string> = {};
let address = 0;
let remoteAddress = '';

/** Accepts every mail and keeps it; just enough SMTP for nodemailer. */
const startMailServer = async () => {
  smtp = createServer((socket) => {
    let mail: string | null = null;
    socket.write('220 test\r\n');
    socket.on('data', (chunk) => {
      const text = String(chunk);
      if (mail !== null) {
        mail += text;
        if (!mail.endsWith('\r\n.\r\n')) return;
        mails.push(mail.replaceAll('=\r\n', '').replaceAll('=3D', '='));
        mail = null;
        socket.write('250 ok\r\n');
      } else if (text.startsWith('DATA')) {
        mail = '';
        socket.write('354 go on\r\n');
      } else if (text.startsWith('QUIT')) socket.end('221 bye\r\n');
      else socket.write('250 ok\r\n');
    });
    socket.on('error', () => undefined);
  });
  smtp.listen(0, '127.0.0.1');
  await once(smtp, 'listening');
  const bound = smtp.address();
  assert.ok(bound && typeof bound === 'object');
  process.env['SMTP_URL'] = `smtp://127.0.0.1:${bound.port}`;
  process.env['MAIL_FROM'] = 'game@example.test';
};

const signUp = async (name = 'player') => {
  const suffix = randomUUID();
  const email = `${name}-${suffix}@example.test`;
  const user = await registerUser(`${name}-${suffix}`, email, PASSWORD);
  userIds.push(user.id);
  return { id: user.id, name: user.username, email };
};
/** An admin of its own, so no test spends another one's rate limit. */
const addAdmin = async () => {
  const admin = await signUp('admin');
  await getDb().update(users).set({ role: 'admin' }).where(eq(users.id, admin.id));
  adminId = admin.id;
  adminHeaders = headersOf(admin.id);
};
const headersOf = (userId: string) => ({
  authorization: `Bearer ${app.jwt.sign({ userId, role: 'player' })}`,
});

before(async () => {
  await runMigrations();
  await initDb();
  const stream: unknown = Reflect.get(logger, pino.symbols.streamSym);
  assert.ok(typeof stream === 'object' && stream);
  Reflect.set(stream, 'write', (line: string) => {
    log += line;
    return true;
  });
  await startMailServer();
  socketUrl = (await app.listen({ port: 0, host: '127.0.0.1' })).replace('http://', 'ws://');
});
beforeEach(async () => {
  remoteAddress = `10.8.0.${++address}`;
  await addAdmin();
});
after(async () => {
  delete process.env['SMTP_URL'];
  smtp.close();
  await deleteTestData({ userIds, sectorIds });
  await app.close();
  await closeDb();
});

const post = (url: string, payload: object, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url: `/api${url}`, payload, headers, remoteAddress });
type Action = Omit<AdminActionRequest, 'reason' | 'password'> & {
  name?: string;
  reason?: string;
  password?: string;
};
const act = (userId: string, action: Action) =>
  post(
    `/admin/players/${userId}/actions`,
    { reason: REASON, password: PASSWORD, ...action },
    adminHeaders
  );
const statusOf = async (response: ReturnType<typeof act>) => (await response).statusCode;
const read = async <T>(url: string) => {
  const response = await app.inject({ url: `/api/admin${url}`, headers: adminHeaders });
  assert.equal(response.statusCode, 200, response.body);
  return response.json<T>();
};
const logOf = async (userId: string) =>
  (await read<AdminPlayerAccount>(`/players/${userId}/account`)).actions;
const me = async (headers: Record<string, string>) =>
  (await app.inject({ url: '/api/auth/me', headers })).statusCode;
const find = (text: string) =>
  post(
    '/admin/players/search',
    { text, sort: 'name', descending: false, filters: {}, limit: 10, offset: 0 },
    adminHeaders
  ).then((response) => response.json<AdminPlayerPage>());

test('a lock ends every access at once while the world goes on, and unlocking gives it back', async () => {
  const player = await signUp();
  const session = headersOf(player.id);
  const { token } = await createApiToken(player.id, { name: 'tool', password: PASSWORD });
  const tool = { authorization: `Bearer ${token}` };
  const stations = async (headers: Record<string, string>) =>
    (await app.inject({ url: '/api/stations', headers })).statusCode;
  const login = (password: string) => post('/auth/login', { email: player.email, password });

  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const station = await createTestStation({ userId: player.id, sectorId: sector.id });
  const due = new Date(Date.now() + 1_500);
  const [building] = await getDb()
    .select()
    .from(stationBuildings)
    .where(eq(stationBuildings.stationId, station.id))
    .limit(1);
  await getDb()
    .update(stationBuildings)
    .set({ upgradeEndsAt: due, upgradePaidCost: [] })
    .where(eq(stationBuildings.id, building!.id));
  const [ships] = await getDb()
    .select()
    .from(stationSpacecrafts)
    .where(eq(stationSpacecrafts.stationId, station.id))
    .limit(1);
  const [trip] = await getDb()
    .insert(spacecraftTrips)
    .values({
      stationSpacecraftId: ships!.id,
      groupSize: 1,
      fromType: 'station',
      fromId: station.id,
      toType: 'station',
      toId: station.id,
      departedAt: new Date(),
      arrivesAt: due,
      purpose: 'transport_return',
    })
    .returning();

  const socket = new WebSocket(socketUrl);
  await once(socket, 'open');
  const greeted = once(socket, 'message');
  socket.send(
    JSON.stringify({ type: 'authenticate', payload: { token: session.authorization.slice(7) } })
  );
  assert.match(String((await greeted)[0]), /authenticated/);
  assert.deepEqual([await me(session), await stations(tool)], [200, 200]);

  // It never pings, so only the server can end it.
  const closed = once(socket, 'close');
  assert.equal(await statusOf(act(player.id, { action: 'lock' })), 204);
  assert.equal((await closed)[0], 4401);
  assert.deepEqual([await me(session), await stations(tool)], [401, 401]);
  const refused = await login(PASSWORD);
  assert.equal(refused.statusCode, 403);
  assert.equal(
    refused.json<ErrorResponse>().error.message,
    'This account is locked. Write to the address in the imprint.'
  );
  const wrong = await login('wrong-password');
  assert.equal(wrong.statusCode, 401);
  assert.equal(wrong.json<ErrorResponse>().error.message, 'Invalid email or password');
  mails.length = 0;
  assert.equal((await post('/auth/forgot-password', { email: player.email })).statusCode, 204);

  await runWorldTick(new Date(due.getTime() + 1_000));
  const [built] = await getDb()
    .select()
    .from(stationBuildings)
    .where(eq(stationBuildings.id, building!.id));
  assert.equal(built?.level, building!.level + 1);
  const [landed] = await getDb()
    .select()
    .from(spacecraftTrips)
    .where(eq(spacecraftTrips.id, trip!.id));
  assert.equal(landed?.status, 'arrived');
  assert.deepEqual(mails, [], 'forgot-password sent nothing');

  assert.equal(await statusOf(act(player.id, { action: 'unlock' })), 204);
  assert.deepEqual([await me(session), await stations(tool)], [200, 200]);
  assert.deepEqual(
    (await logOf(player.id)).map(({ action, reason }) => [action, reason]),
    [
      ['unlock', REASON],
      ['lock', REASON],
    ]
  );
});

test('an action needs the right password, a player, a reason and a fitting state', async () => {
  const player = await signUp();
  const wrong = await act(player.id, { action: 'lock', password: 'wrong-password' });
  assert.equal(wrong.statusCode, 401);
  assert.equal(wrong.json<ErrorResponse>().error.code, 'INVALID_CREDENTIALS');
  assert.equal(await me(adminHeaders), 200, 'the admin stays logged in');

  const bot = await createTestUser({ role: 'bot' });
  const gone = await createTestUser({ status: 'inactive' });
  userIds.push(bot.id, gone.id);
  for (const id of [bot.id, gone.id, adminId, randomUUID()]) {
    assert.equal(await statusOf(act(id, { action: 'lock' })), 404);
  }
  await addAdmin();
  for (const reason of ['', '  ab  ', 'x'.repeat(501), 'null\0byte']) {
    assert.equal(await statusOf(act(player.id, { action: 'lock', reason })), 400);
  }
  assert.equal(await statusOf(act(player.id, { action: 'unlock' })), 400);
  assert.deepEqual(await logOf(player.id), []);

  const locks = await Promise.all(
    [1, 2].map(() => statusOf(act(player.id, { action: 'lock', reason: '  Spam  ' })))
  );
  assert.deepEqual(locks.sort(), [204, 400]);
  assert.equal(await statusOf(act(player.id, { action: 'password_link' })), 400);
  const entries = await logOf(player.id);
  assert.deepEqual(
    entries.map(({ action, reason, previousName }) => [action, reason, previousName]),
    [['lock', 'Spam', null]]
  );
  assert.match(entries[0]!.admin, /^admin-/);
});

test('the eleventh attempt within a minute is refused, wrong passwords included', async () => {
  const player = await signUp();
  const attempts = [];
  for (let n = 0; n < 10; n += 1) {
    attempts.push(await statusOf(act(player.id, { action: 'lock', password: 'guess' })));
  }
  assert.deepEqual(new Set(attempts), new Set([401]));
  assert.equal(await statusOf(act(player.id, { action: 'lock' })), 429);
  await addAdmin();
  assert.equal(await statusOf(act(player.id, { action: 'lock' })), 204, 'counted per admin');
});

test('without its log entry an action changes nothing', async () => {
  const player = await signUp();
  const request = { reason: REASON, password: PASSWORD };
  // No such admin, so the entry breaks its foreign key.
  await assert.rejects(applyAdminAction(randomUUID(), player.id, { action: 'lock', ...request }));
  await assert.rejects(
    applyAdminAction(randomUUID(), player.id, { action: 'rename', name: 'Someone', ...request })
  );
  const [row] = await getDb().select().from(users).where(eq(users.id, player.id));
  assert.deepEqual([row?.status, row?.username], ['active', player.name]);
});

test('a password link is mailed once, works once and is logged nowhere', async () => {
  const player = await signUp();
  mails.length = 0;
  log = '';
  const sent = await act(player.id, { action: 'password_link' });
  assert.deepEqual([sent.statusCode, sent.body], [204, '']);
  assert.equal(mails.length, 1);
  assert.match(mails[0]!, new RegExp(`^To: ${player.email}\r$`, 'm'));
  const token = /reset-password#([\w.-]+)/.exec(mails[0]!)?.[1];
  assert.ok(token);
  const reset = () => post('/auth/reset-password', { token, newPassword: 'a-brand-new-password' });
  assert.equal((await reset()).statusCode, 204);
  assert.equal((await reset()).statusCode, 400);

  const port = process.env['SMTP_URL'];
  process.env['SMTP_URL'] = 'smtp://127.0.0.1:1';
  const failed = await act(player.id, { action: 'password_link' });
  process.env['SMTP_URL'] = port;
  assert.equal(failed.statusCode, 500);
  assert.equal(failed.json<ErrorResponse>().error.message, 'The mail could not be sent');
  assert.equal((await logOf(player.id)).length, 2, 'the attempt stays in the log');

  assert.match(log, /"code":"E[A-Z]+".*could not be sent/, 'the log tells what went wrong');
  for (const secret of [token, 'reset-password#', player.email, player.name, PASSWORD, REASON]) {
    assert.ok(!log.includes(secret), 'nothing personal in the server log');
  }
});

test('a new name must be free and allowed, and the list finds it at once', async () => {
  const [player, other, third] = [await signUp(), await signUp('taken'), await signUp()];
  assert.equal((await find(player.name)).total, 1);
  const rename = (id: string, name: string) => act(id, { action: 'rename', name });
  assert.equal(await statusOf(rename(player.id, other.name.toUpperCase())), 409);
  assert.equal(await statusOf(rename(player.id, 'Orion-Bot-7')), 400);
  assert.equal(await statusOf(rename(player.id, player.name)), 400);
  assert.deepEqual(await logOf(player.id), []);

  const shouted = player.name.toUpperCase();
  assert.equal(await statusOf(rename(player.id, ` ${shouted} `)), 204, 'only the case changed');
  const fresh = `fresh-${randomUUID()}`;
  const race = await Promise.all([
    statusOf(rename(player.id, fresh)),
    statusOf(rename(third.id, fresh)),
  ]);
  assert.deepEqual(race.sort(), [204, 409]);
  const found = await find(fresh);
  assert.equal(found.total, 1);
  const winner = found.players[0]!.id;
  assert.deepEqual(
    (await logOf(winner)).at(0)?.previousName,
    winner === player.id ? shouted : third.name
  );
  await act(winner, { action: 'lock' });
  assert.equal((await find(fresh)).players[0]?.status, 'banned');
});

test('two renames that swap names at the same moment are refused, not broken', async () => {
  const [one, two] = [await signUp(), await signUp()];
  const rename = (id: string, name: string) =>
    applyAdminAction(adminId, id, { action: 'rename', name, reason: REASON, password: PASSWORD });
  // Guards the outcome only: the deadlock such a swap can end in is too rare to be provoked here.
  for (let round = 0; round < 5; round += 1) {
    const results = await Promise.allSettled([rename(one.id, two.name), rename(two.id, one.name)]);
    assert.deepEqual(
      results.map((result) => (result.status === 'rejected' ? result.reason.code : 'renamed')),
      [ErrorCode.ALREADY_EXISTS, ErrorCode.ALREADY_EXISTS]
    );
  }
  assert.deepEqual([await logOf(one.id), await logOf(two.id)], [[], []]);
});

test('deleting an account deletes its log and no other', async () => {
  const [player, other] = [await signUp(), await signUp()];
  await act(player.id, { action: 'rename', name: `renamed-${player.id}` });
  await act(other.id, { action: 'rename', name: `renamed-${other.id}` });
  await deleteAccount(player.id, PASSWORD);
  const rows = (userId: string) =>
    getDb().select().from(adminActions).where(eq(adminActions.userId, userId));
  assert.deepEqual(await rows(player.id), []);
  assert.equal((await rows(other.id)).length, 1);
});
