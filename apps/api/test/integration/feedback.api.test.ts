import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { FEEDBACK } from '@orions-frontier/game-config';
import type {
  AdminFeedbackPage,
  AdminOverview,
  ErrorResponse,
  SentFeedback,
} from '@orions-frontier/shared';
import { desc, eq } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { feedback } from '../../src/lib/db/schema/feedback.js';
import { deleteAccount } from '../../src/services/account/index.js';
import { createApiToken, registerUser } from '../../src/services/auth/index.js';
import { sendFeedback } from '../../src/services/feedback/index.js';
import { createTestUser, deleteTestData } from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const app = await buildTestApp();
const userIds: string[] = [];
const PASSWORD = 'correct-password';
let admin: Record<string, string>;

const addUser = async (overrides: Parameters<typeof createTestUser>[0] = {}) => {
  const user = await createTestUser(overrides);
  userIds.push(user.id);
  return user;
};
const signUp = async () => {
  const suffix = randomUUID();
  const user = await registerUser(`talker-${suffix}`, `talker-${suffix}@x.test`, PASSWORD);
  userIds.push(user.id);
  return user.id;
};

before(async () => {
  await runMigrations();
  await initDb();
  admin = authHeaders(app, (await addUser({ role: 'admin' })).id);
});
after(async () => {
  await deleteTestData({ userIds });
  await app.close();
  await closeDb();
});

const send = (headers: Record<string, string>, body: string, mayAskBack = false) =>
  app.inject({ method: 'POST', url: '/api/me/feedback', headers, payload: { body, mayAskBack } });
const stored = (userId: string) =>
  getDb()
    .select()
    .from(feedback)
    .where(eq(feedback.userId, userId))
    .orderBy(desc(feedback.createdAt));
const list = async (query: string) => {
  const response = await app.inject({ url: `/api/admin/feedback?${query}`, headers: admin });
  assert.equal(response.statusCode, 200, response.body);
  return response.json<AdminFeedbackPage>();
};
const mark = (id: string, done: boolean) =>
  app.inject({
    method: 'PUT',
    url: `/api/admin/feedback/${id}`,
    headers: admin,
    payload: { done },
  });

test('a message is stored trimmed, and an account sends five an hour', async () => {
  const [userId, other] = [await signUp(), await signUp()];
  const headers = authHeaders(app, userId);
  for (const wrong of ['', ' \n\t ', 'x'.repeat(FEEDBACK.BODY_MAX + 1), 'a\0b']) {
    assert.equal((await send(headers, wrong)).statusCode, 400);
  }
  assert.equal((await send({}, 'Hello')).statusCode, 401);
  const { token } = await createApiToken(userId, { name: 'test', password: PASSWORD });
  assert.equal((await send({ authorization: `Bearer ${token}` }, 'Hello')).statusCode, 403);
  assert.deepEqual(await stored(userId), [], 'nothing of this was stored');

  assert.equal((await send(headers, '  First\n\nsecond line  ', true)).statusCode, 201);
  const [message] = await stored(userId);
  assert.partialDeepStrictEqual(message, {
    body: 'First\n\nsecond line',
    mayAskBack: true,
    doneAt: null,
  });
  assert.equal((await send(headers, 'x'.repeat(FEEDBACK.BODY_MAX))).statusCode, 201);
  for (let sent = 2; sent < FEEDBACK.PER_HOUR; sent += 1) {
    assert.equal((await send(headers, `Message ${sent}`)).statusCode, 201);
  }
  const tooMany = await send(headers, 'One more');
  assert.equal(tooMany.statusCode, 429);
  assert.equal(tooMany.json<ErrorResponse>().error.code, 'RATE_LIMITED');
  assert.equal((await stored(userId)).length, FEEDBACK.PER_HOUR);
  assert.equal((await send(authHeaders(app, other), 'Me too')).statusCode, 201);
});

test('the panel lists, filters and pages, and marks a message done and open again', async () => {
  const [author, neighbour] = [await addUser(), await addUser()];
  // In the future, so the newest of the shared database are these.
  const at = (minute: number) => new Date(Date.UTC(2099, 0, 1, 0, minute));
  for (const minute of [1, 2, 3, 3]) {
    await sendFeedback(author.id, { body: `At ${minute}`, mayAskBack: minute === 1 }, at(minute));
  }
  await sendFeedback(neighbour.id, { body: 'Neighbour', mayAskBack: false }, at(9));

  const mine = `playerId=${author.id}`;
  const all = await list(mine);
  assert.equal(all.total, 4);
  assert.deepEqual(
    all.entries.map(({ body }) => body),
    ['At 3', 'At 3', 'At 2', 'At 1']
  );
  assert.deepEqual(all.entries[3], {
    id: all.entries[3]?.id,
    author: { id: author.id, name: author.username, hasPage: true },
    body: 'At 1',
    mayAskBack: true,
    createdAt: at(1).toISOString(),
    doneAt: null,
    answer: null,
    answeredAt: null,
    answerSeen: false,
  });
  assert.ok(!JSON.stringify(await list('state=open')).includes(author.email), 'no email address');
  const paged = [];
  for (let offset = 0; offset < 4; offset += 1) {
    paged.push(...(await list(`${mine}&limit=1&offset=${offset}`)).entries);
  }
  assert.deepEqual(paged, all.entries);

  const overview = async () => {
    const response = await app.inject({ url: '/api/admin/overview?days=7', headers: admin });
    return response.json<AdminOverview>();
  };
  const { id } = (await list('state=open&limit=1')).entries[0]!;
  const before = await overview();
  assert.equal(before.openFeedback.entries[0]?.body, 'Neighbour');
  assert.equal(before.openFeedback.entries.length, 5);

  assert.equal((await mark(id, true)).statusCode, 204);
  const after = await overview();
  assert.equal(after.computedAt, before.computedAt, 'the rest comes from the cache');
  assert.equal(after.openFeedback.total, before.openFeedback.total - 1);
  assert.ok(!after.openFeedback.entries.some((entry) => entry.id === id));

  const theirs = `playerId=${neighbour.id}`;
  const done = (await list(`${theirs}&state=done`)).entries[0];
  assert.ok(done?.doneAt);
  assert.equal((await list(`${theirs}&state=open`)).total, 0);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal((await mark(id, true)).statusCode, 204);
  assert.equal((await list(theirs)).entries[0]?.doneAt, done.doneAt, 'the first time stays');
  assert.equal((await mark(id, false)).statusCode, 204);
  assert.equal((await list(`${theirs}&state=open`)).entries[0]?.doneAt, null);

  assert.equal((await mark(randomUUID(), true)).statusCode, 404);
  const wrong = await app.inject({ url: '/api/admin/feedback?state=lost', headers: admin });
  assert.equal(wrong.statusCode, 400);
});

test('an answer reaches only its player, is new until it is opened, and can be replaced', async () => {
  const [author, other] = [await addUser(), await addUser()];
  const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));
  for (const minute of [1, 2]) {
    await sendFeedback(author.id, { body: `At ${minute}`, mayAskBack: false }, at(minute));
  }
  const answer = async (id: string, text: string, headers = admin) => {
    const response = await app.inject({
      method: 'PUT',
      url: `/api/admin/feedback/${id}/answer`,
      headers,
      payload: { answer: text },
    });
    return response.statusCode;
  };
  const mine = async (userId: string) => {
    const response = await app.inject({
      url: '/api/me/feedback',
      headers: authHeaders(app, userId),
    });
    assert.equal(response.statusCode, 200, response.body);
    return response.json<SentFeedback[]>();
  };
  const seen = async (userId: string, until: string) => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/me/feedback/seen',
      headers: authHeaders(app, userId),
      payload: { until },
    });
    assert.equal(response.statusCode, 204, response.body);
  };
  const first = (await mine(author.id)).find(({ body }) => body === 'At 1');
  assert.ok(first);
  assert.equal(await answer(first.id, 'Mine', authHeaders(app, author.id)), 403);
  assert.equal(await answer(first.id, '  '), 400);
  assert.equal(await answer(randomUUID(), 'Hello'), 404);
  assert.equal(await answer(first.id, ' Fixed today '), 204);

  const [answered, rest] = await mine(author.id);
  assert.partialDeepStrictEqual(answered, { id: first.id, answer: 'Fixed today', isNew: true });
  assert.partialDeepStrictEqual(rest, { answer: null, answeredAt: null, isNew: false });
  assert.deepEqual(await mine(other.id), []);
  const entryOf = async () =>
    (await list(`playerId=${author.id}&state=done`)).entries.find(({ id }) => id === first.id);
  assert.partialDeepStrictEqual(await entryOf(), { answer: 'Fixed today', answerSeen: false });

  const until = answered?.answeredAt ?? '';
  await seen(author.id, new Date(Date.parse(until) - 1).toISOString());
  await seen(other.id, until);
  assert.equal((await mine(author.id))[0]?.isNew, true, 'not the one they have seen');
  await seen(author.id, until);
  assert.equal((await mine(author.id))[0]?.isNew, false);
  assert.equal((await entryOf())?.answerSeen, true);

  assert.equal(await answer(first.id, 'Fixed tomorrow'), 204);
  assert.partialDeepStrictEqual((await mine(author.id))[0], {
    answer: 'Fixed tomorrow',
    isNew: true,
  });
});

test('a closed account leaves no feedback behind, not even one sent at the same moment', async () => {
  const [leaver, stayer] = [await signUp(), await signUp()];
  const message = { body: 'Goodbye', mayAskBack: true };
  await sendFeedback(leaver, message);
  await sendFeedback(stayer, message);
  await Promise.allSettled([
    deleteAccount(leaver, PASSWORD),
    ...Array.from({ length: 20 }, () => sendFeedback(leaver, message)),
  ]);
  assert.deepEqual(await stored(leaver), []);
  assert.equal((await stored(stayer)).length, 1);
  await assert.rejects(sendFeedback(leaver, message), { code: 'UNAUTHORIZED' });
  assert.equal((await send(authHeaders(app, leaver), 'Still here')).statusCode, 401);
});
