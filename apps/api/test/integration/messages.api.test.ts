import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { MESSAGES } from '@orions-frontier/game-config';
import type {
  BlockedUser,
  Conversation,
  ConversationList,
  ErrorResponse,
} from '@orions-frontier/shared';
import { and, sql } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { directMessages } from '../../src/lib/db/schema/index.js';
import { createTestUser, deleteTestData } from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const app = await buildTestApp();
const ids: Record<'a' | 'b' | 'c' | 'bot' | 'banned', string> = {
  a: '',
  b: '',
  c: '',
  bot: '',
  banned: '',
};

before(async () => {
  await runMigrations();
  await initDb();
  ids.a = (await createTestUser()).id;
  ids.b = (await createTestUser()).id;
  ids.c = (await createTestUser()).id;
  ids.bot = (await createTestUser({ role: 'bot' })).id;
  ids.banned = (await createTestUser({ status: 'banned' })).id;
});

after(async () => {
  await deleteTestData({ userIds: Object.values(ids) });
  await app.close();
  await closeDb();
});

const as = (from: keyof typeof ids) => ({
  get: (url: string) => app.inject({ url: `/api/me/${url}`, headers: authHeaders(app, ids[from]) }),
  send: (to: string, body: string) =>
    app.inject({
      method: 'POST',
      url: `/api/me/conversations/${to}/messages`,
      headers: authHeaders(app, ids[from]),
      payload: { body },
    }),
  call: (method: 'POST' | 'PUT' | 'DELETE', url: string) =>
    app.inject({ method, url: `/api/me/${url}`, headers: authHeaders(app, ids[from]) }),
});

const reason = (response: Awaited<ReturnType<typeof app.inject>>) => {
  const details = response.json<ErrorResponse>().error.details;
  return details && !Array.isArray(details) ? details.reason : undefined;
};

test('a message shows as unread for the recipient until the conversation is read', async () => {
  const sent = await as('a').send(ids.b, '  Truce until Friday?  ');
  assert.equal(sent.statusCode, 201);
  assert.equal(sent.json<{ body: string }>().body, 'Truce until Friday?');

  const inbox = (await as('b').get('conversations')).json<ConversationList>();
  assert.equal(inbox.unread, 1);
  assert.partialDeepStrictEqual(inbox.conversations[0], {
    userId: ids.a,
    preview: 'Truce until Friday?',
    lastFromMe: false,
  });

  const outbox = (await as('a').get('conversations')).json<ConversationList>();
  assert.equal(outbox.unread, 0);
  assert.equal(outbox.conversations[0]?.lastFromMe, true);

  const thread = (await as('b').get(`conversations/${ids.a}`)).json<Conversation>();
  assert.equal(thread.messages.length, 1);
  assert.equal(thread.messages[0]?.fromMe, false);
  assert.equal((await as('b').get('conversations')).json<ConversationList>().unread, 1);

  assert.equal((await as('b').call('POST', `conversations/${ids.a}/read`)).statusCode, 204);
  assert.equal((await as('b').get('conversations')).json<ConversationList>().unread, 0);
});

test("a third player cannot read someone else's conversation", async () => {
  const thread = (await as('c').get(`conversations/${ids.a}`)).json<Conversation>();
  assert.deepEqual(thread.messages, []);
});

test('messages to yourself, bots, banned or unknown players and empty messages are refused', async () => {
  assert.equal(reason(await as('a').send(ids.a, 'hi')), 'self');
  assert.equal(reason(await as('a').send(ids.bot, 'hi')), 'bot');
  assert.equal((await as('a').send(ids.banned, 'hi')).statusCode, 404);
  assert.equal((await as('a').send(randomUUID(), 'hi')).statusCode, 404);
  assert.equal((await as('a').send(ids.b, '   ')).statusCode, 400);
  assert.equal((await as('a').send(ids.b, 'x'.repeat(MESSAGES.BODY_MAX + 1))).statusCode, 400);
});

test('blocking hides the blocked player and stops messages both ways until unblocked', async () => {
  await as('a').send(ids.b, 'Still there?');
  const blocked = await as('b').call('PUT', `blocks/${ids.a}`);
  assert.equal(blocked.statusCode, 200);
  assert.deepEqual(
    blocked.json<BlockedUser[]>().map((b) => b.userId),
    [ids.a]
  );
  assert.equal((await as('b').call('PUT', `blocks/${ids.a}`)).statusCode, 200, 'idempotent');

  assert.equal(reason(await as('a').send(ids.b, 'Hello?')), 'blocked');
  assert.equal(reason(await as('b').send(ids.a, 'Go away')), 'unblock_first');

  const inbox = (await as('b').get('conversations')).json<ConversationList>();
  assert.equal(inbox.unread, 0);
  assert.ok(!inbox.conversations.some((c) => c.userId === ids.a));
  const thread = (await as('b').get(`conversations/${ids.a}`)).json<Conversation>();
  assert.equal(thread.user.blocked, true);
  assert.deepEqual(thread.messages, []);

  const unblocked = await as('b').call('DELETE', `blocks/${ids.a}`);
  assert.deepEqual(unblocked.json<BlockedUser[]>(), []);
  const back = (await as('b').get(`conversations/${ids.a}`)).json<Conversation>();
  assert.equal(back.user.blocked, false);
  assert.equal(back.messages[0]?.body, 'Still there?');
  assert.equal((await as('b').get('conversations')).json<ConversationList>().unread, 1);
});

test('a conversation keeps only its newest messages and pages to older ones', async () => {
  const start = Date.now() - 1_000_000;
  await getDb()
    .insert(directMessages)
    .values(
      Array.from({ length: MESSAGES.KEPT_PER_PAIR }, (_, i) => ({
        senderId: ids.a,
        recipientId: ids.c,
        body: `old ${i}`,
        createdAt: new Date(start + i * 1_000),
        readAt: new Date(),
      }))
    );
  assert.equal((await as('c').send(ids.a, 'newest')).statusCode, 201);

  const pair = and(
    sql`least(${directMessages.senderId}, ${directMessages.recipientId}) = least(${ids.a}::uuid, ${ids.c}::uuid)`,
    sql`greatest(${directMessages.senderId}, ${directMessages.recipientId}) = greatest(${ids.a}::uuid, ${ids.c}::uuid)`
  );
  const rows = await getDb().select({ body: directMessages.body }).from(directMessages).where(pair);
  assert.equal(rows.length, MESSAGES.KEPT_PER_PAIR);
  assert.ok(!rows.some((r) => r.body === 'old 0'), 'the oldest message is gone');

  const first = (await as('a').get(`conversations/${ids.c}`)).json<Conversation>();
  assert.equal(first.messages[0]?.body, 'newest');
  assert.equal(first.messages.length, MESSAGES.PAGE);
  assert.equal(first.hasMore, true);
  const before = encodeURIComponent(first.messages.at(-1)!.createdAt);
  const older = (await as('a').get(`conversations/${ids.c}?before=${before}`)).json<Conversation>();
  assert.ok(older.messages.every((m) => m.createdAt < first.messages.at(-1)!.createdAt));
});
