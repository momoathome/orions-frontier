import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { asc, eq } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { activityTotals, playerActivity } from '../../src/lib/db/schema/player-activity.js';
import { users } from '../../src/lib/db/schema/users.js';
import { deleteAccount } from '../../src/services/account/index.js';
import {
  findUserById,
  markUserSeen,
  pruneActivity,
  registerUser,
} from '../../src/services/auth/index.js';
import { createTestUser, deleteTestData } from '../helpers/fixtures.js';

const userIds: string[] = [];
// A signup day no other test uses, so the sums belong to this file alone.
const signup = new Date('2001-03-01T12:00:00Z');

before(async () => {
  await runMigrations();
  await initDb();
});
after(async () => {
  await getDb().delete(activityTotals).where(eq(activityTotals.signupDay, '2001-03-01'));
  await deleteTestData({ userIds, sectorIds: [] });
  await closeDb();
});

const seen = async (id: string, at: string) => {
  const user = await findUserById(id);
  assert.ok(user);
  await markUserSeen(user, new Date(at));
};
const daysOf = async (userId: string) =>
  (
    await getDb()
      .select()
      .from(playerActivity)
      .where(eq(playerActivity.userId, userId))
      .orderBy(asc(playerActivity.day))
  ).map((row) => row.day);
const totals = async () =>
  (
    await getDb()
      .select()
      .from(activityTotals)
      .where(eq(activityTotals.signupDay, '2001-03-01'))
      .orderBy(asc(activityTotals.day))
  ).map((row) => [row.day, row.players]);

test('each player counts once a day, and the sums outlive pruning and the account', async () => {
  const password = 'correct-password';
  const suffix = randomUUID();
  const leaver = await registerUser(`activity-${suffix}`, `activity-${suffix}@x.test`, password);
  await getDb().update(users).set({ createdAt: signup }).where(eq(users.id, leaver.id));
  const [stayer, bot] = await Promise.all([
    createTestUser({ createdAt: signup }),
    createTestUser({ createdAt: signup, role: 'bot' }),
  ]);
  userIds.push(leaver.id, stayer.id, bot.id);

  // A page load sends many requests at once.
  await Promise.all(Array.from({ length: 5 }, () => seen(leaver.id, '2001-03-01T12:00:00Z')));
  await seen(stayer.id, '2001-03-01T23:58:00Z');
  await seen(bot.id, '2001-03-01T12:00:00Z');
  // Within ten minutes, but on the next day.
  await seen(stayer.id, '2001-03-02T00:02:00Z');
  const expected = [
    ['2001-03-01', 2],
    ['2001-03-02', 1],
  ];
  assert.deepEqual(await totals(), expected);
  assert.deepEqual(await daysOf(stayer.id), ['2001-03-01', '2001-03-02']);
  assert.deepEqual(await daysOf(bot.id), []);

  await pruneActivity(new Date('2001-05-31T12:00:00Z'));
  assert.deepEqual(await daysOf(stayer.id), ['2001-03-02'], 'older than 90 days is gone');

  const beforeDeletion = await findUserById(leaver.id);
  await seen(leaver.id, '2001-06-01T12:00:00Z');
  await deleteAccount(leaver.id, password);
  assert.deepEqual(await daysOf(leaver.id), []);
  // A request that was checked just before the deletion must not bring the player back.
  await markUserSeen(beforeDeletion!, new Date('2001-06-02T12:00:00Z'));
  assert.deepEqual(await daysOf(leaver.id), []);
  assert.deepEqual(await totals(), [...expected, ['2001-06-01', 1]]);
});
