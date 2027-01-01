import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { AdminAnnouncement, Announcement } from '@orions-frontier/shared';
import { eq } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { announcements } from '../../src/lib/db/schema/announcements.js';
import { users } from '../../src/lib/db/schema/users.js';
import { createTestUser, deleteTestData } from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const HOUR = 3_600_000;
const ADMIN_PATH = '/api/admin/announcements';
const fromNow = (ms: number) => new Date(Date.now() + ms).toISOString();
let app: Awaited<ReturnType<typeof buildTestApp>>;
let adminId = '';
let playerId = '';
let newcomerId = '';

before(async () => {
  await runMigrations();
  await initDb();
  app = await buildTestApp();
  await app.ready();
  const addUser = async (values: Partial<typeof users.$inferInsert>) => {
    const { id } = await createTestUser();
    await getDb().update(users).set(values).where(eq(users.id, id));
    return id;
  };
  adminId = await addUser({ role: 'admin' });
  playerId = await addUser({ createdAt: new Date(Date.now() - HOUR) });
  newcomerId = await addUser({ createdAt: new Date(Date.now() + HOUR) });
});
after(async () => {
  await getDb().delete(announcements);
  await deleteTestData({ userIds: [adminId, playerId, newcomerId] });
  await app.close();
  await closeDb();
});

const call = (
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  url: string,
  userId: string,
  body?: object
) =>
  app.inject({
    method,
    url,
    headers: authHeaders(app, userId),
    ...(body && { payload: body }),
  });
const announce = async (title: string, body = '', bannerUntil = fromNow(HOUR)) => {
  const response = await call('POST', ADMIN_PATH, adminId, { title, body, bannerUntil });
  assert.equal(response.statusCode, 201, response.body);
  const all = (await call('GET', ADMIN_PATH, adminId)).json<AdminAnnouncement[]>();
  return all.find((entry) => entry.title === title)!;
};
/** Title and whether its banner shows, in the order of the answer. */
const seenBy = async (userId: string) =>
  (await call('GET', '/api/me/announcements', userId))
    .json<Announcement[]>()
    .map(({ title, bannerUntil }) => [title, bannerUntil !== null]);

test('players see running notices and all news, newcomers without the banner of old news', async () => {
  const over = await announce('Old notice');
  const oldNews = await announce('Old news', 'What changed');
  await getDb()
    .update(announcements)
    .set({ bannerUntil: new Date(Date.now() - 1_000) })
    .where(eq(announcements.id, over.id));
  await getDb()
    .update(announcements)
    .set({ bannerUntil: new Date(Date.now() - 1_000) })
    .where(eq(announcements.id, oldNews.id));
  await announce('News', 'Line one\nLine two');
  await announce(' Update at 20:00 CET ');
  assert.deepEqual(await seenBy(playerId), [
    ['Update at 20:00 CET', true],
    ['News', true],
    ['Old news', false],
  ]);
  assert.deepEqual(await seenBy(newcomerId), [
    ['Update at 20:00 CET', true],
    ['News', false],
    ['Old news', false],
  ]);
});

test('an announcement can be changed and deleted', async () => {
  const { id, createdAt } = await announce('Update at 20:00');
  const changed = { title: 'Update at 21:00', body: 'Later', bannerUntil: fromNow(2 * HOUR) };
  const path = `${ADMIN_PATH}/${id}`;
  assert.equal((await call('PUT', path, adminId, changed)).statusCode, 204);
  const all = (await call('GET', ADMIN_PATH, adminId)).json<AdminAnnouncement[]>();
  assert.deepEqual(
    all.find((entry) => entry.id === id),
    { id, createdAt, ...changed }
  );
  assert.equal((await call('DELETE', path, adminId)).statusCode, 204);
  assert.ok(!(await seenBy(playerId)).some(([title]) => title === changed.title));
  assert.equal((await call('DELETE', path, adminId)).statusCode, 404);
  assert.equal((await call('PUT', path, adminId, changed)).statusCode, 404);
});

test('only admins announce, and only what the database can keep', async () => {
  const body = { title: 'Hello', body: '', bannerUntil: fromNow(HOUR) };
  const path = `${ADMIN_PATH}/${randomUUID()}`;
  for (const [method, url] of [
    ['GET', ADMIN_PATH],
    ['POST', ADMIN_PATH],
    ['PUT', path],
    ['DELETE', path],
  ] as const) {
    const response = await call(method, url, playerId, method === 'GET' ? undefined : body);
    assert.ok([403, 404].includes(response.statusCode), `${method} ${response.statusCode}`);
  }
  assert.equal((await app.inject({ url: '/api/me/announcements' })).statusCode, 401);
  for (const wrong of [
    { title: '  ' },
    { title: 'x'.repeat(121) },
    { title: 'null\0byte' },
    { body: 'x'.repeat(4_001) },
    { bannerUntil: 'tomorrow' },
  ]) {
    const response = await call('POST', ADMIN_PATH, adminId, { ...body, ...wrong });
    assert.equal(response.statusCode, 400);
  }
  assert.ok(!(await seenBy(playerId)).some(([title]) => title === 'Hello'));
});
