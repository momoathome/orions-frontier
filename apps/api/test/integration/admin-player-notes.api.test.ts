import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { PLAYER_NOTE_MAX, type AdminPlayerAccount } from '@orions-frontier/shared';
import { eq } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { playerNotes } from '../../src/lib/db/schema/player-notes.js';
import { deleteAccount } from '../../src/services/account/index.js';
import { addPlayerNote, prunePlayerNotes, registerUser } from '../../src/services/auth/index.js';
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

const write = async (playerId: string, body: string) =>
  (
    await app.inject({
      method: 'POST',
      url: `/api/admin/players/${playerId}/notes`,
      headers: admin,
      payload: { body },
    })
  ).statusCode;
const remove = async (playerId: string, noteId: string) =>
  (
    await app.inject({
      method: 'DELETE',
      url: `/api/admin/players/${playerId}/notes/${noteId}`,
      headers: admin,
    })
  ).statusCode;
const notesOf = async (playerId: string) => {
  const response = await app.inject({
    url: `/api/admin/players/${playerId}/account`,
    headers: admin,
  });
  assert.equal(response.statusCode, 200, response.body);
  return response.json<AdminPlayerAccount>().notes;
};
const stored = (userId: string) =>
  getDb().select().from(playerNotes).where(eq(playerNotes.userId, userId));

test('notes are written and deleted on the page of one player, also of a locked one', async () => {
  const [player, other] = [await addUser(), await addUser({ status: 'banned' })];
  for (const wrong of [' ', 'x'.repeat(PLAYER_NOTE_MAX + 1)]) {
    assert.equal(await write(player.id, wrong), 400);
  }
  assert.equal(await write(player.id, ' Warned on 3 January '), 201);
  assert.equal(await write(player.id, 'Warned again'), 201);
  assert.equal(await write(other.id, 'Locked'), 201);
  const notes = await notesOf(player.id);
  assert.deepEqual(
    notes.map(({ body }) => body),
    ['Warned again', 'Warned on 3 January']
  );
  const first = notes[1];
  assert.ok(first);
  assert.equal(await remove(other.id, first.id), 404, 'the note of somebody else');
  assert.equal(await remove(player.id, first.id), 204);
  assert.equal(await remove(player.id, first.id), 404);
  assert.equal((await notesOf(player.id)).length, 1);
  assert.equal((await notesOf(other.id)).length, 1);

  const bot = await addUser({ role: 'bot' });
  for (const id of [bot.id, randomUUID()]) assert.equal(await write(id, 'Nobody'), 404);
});

test('a note ends after a year', async () => {
  const player = await addUser();
  const now = new Date('2026-06-01T00:00:00.000Z');
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
  await addPlayerNote(player.id, 'Old', daysAgo(365));
  await addPlayerNote(player.id, 'Recent', daysAgo(364));
  await prunePlayerNotes(now);
  const [left, ...more] = await notesOf(player.id);
  assert.deepEqual([left?.body, more.length], ['Recent', 0]);
  assert.equal(left?.endsAt, daysAgo(-1).toISOString());
});

test('no note outlives its account, not even one written at the same moment', async () => {
  const suffix = randomUUID();
  const { id } = await registerUser(`noted-${suffix}`, `noted-${suffix}@x.test`, PASSWORD);
  userIds.push(id);
  await addPlayerNote(id, 'Warned');
  const [deleted] = await Promise.allSettled([
    deleteAccount(id, PASSWORD),
    ...Array.from({ length: 10 }, () => addPlayerNote(id, 'Warned')),
  ]);
  assert.equal(deleted.status, 'fulfilled');
  assert.deepEqual(await stored(id), []);
  await assert.rejects(addPlayerNote(id, 'Too late'), { code: 'NOT_FOUND' });
});
