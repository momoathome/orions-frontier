import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import {
  ErrorCode,
  type AdminActionPage,
  type AdminAlliance,
  type AdminPlayerAccount,
  type ErrorResponse,
} from '@orions-frontier/shared';
import { eq } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { allianceMembers, alliances } from '../../src/lib/db/schema/alliances.js';
import { logbookEntries } from '../../src/lib/db/schema/logbook-entries.js';
import { users } from '../../src/lib/db/schema/users.js';
import { applyAllianceAction } from '../../src/services/admin/alliance-actions.js';
import {
  applyToAlliance,
  createAlliance,
  getAlliance,
  getMyAlliance,
} from '../../src/services/alliance/index.js';
import { createTestUser, deleteTestData } from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

let app: Awaited<ReturnType<typeof buildTestApp>>;
let adminId = '';
const userIds: string[] = [];
const LONG_AGO = new Date(Date.now() - 48 * 3_600_000);

const addUser = async (overrides: Parameters<typeof createTestUser>[0] = {}) => {
  const user = await createTestUser({ createdAt: LONG_AGO, ...overrides });
  userIds.push(user.id);
  return user;
};
before(async () => {
  await runMigrations();
  await initDb();
  app = await buildTestApp();
  await app.ready();
  adminId = (await addUser({ role: 'admin' })).id;
});
after(async () => {
  await deleteTestData({ userIds });
  await app.close();
  await closeDb();
});

const unique = () => Math.random().toString(36).slice(2, 6);
const found = async (founderId: string) => {
  const { alliance } = await createAlliance(founderId, {
    tag: `T${unique()}`,
    name: `N ${unique()}${unique()}`,
  });
  return { ...alliance!, label: `[${alliance!.tag}] ${alliance!.name}` };
};
/** A member who joined this many hours ago. */
const addMember = async (
  allianceId: string,
  hoursAgo: number,
  role: 'officer' | 'member' = 'member'
) => {
  const user = await addUser();
  await getDb()
    .insert(allianceMembers)
    .values({
      userId: user.id,
      allianceId,
      role,
      joinedAt: new Date(Date.now() - hoursAgo * 3_600_000),
    });
  return user;
};
const act = async (allianceId: string, body: object) => {
  const response = await app.inject({
    method: 'POST',
    url: `/api/admin/alliances/${allianceId}/actions`,
    headers: authHeaders(app, adminId),
    payload: body,
  });
  return {
    status: response.statusCode,
    message: response.statusCode === 204 ? '' : response.json<ErrorResponse>().error.message,
  };
};
const rename = (id: string, tag: string, name: string) =>
  act(id, { action: 'rename_alliance', tag, name });
const add = (id: string, username: string) => act(id, { action: 'add_member', username });
const remove = (id: string, userId: string) => act(id, { action: 'remove_member', userId });
const get = async <T>(url: string) => {
  const response = await app.inject({
    url: `/api/admin${url}`,
    headers: authHeaders(app, adminId),
  });
  assert.equal(response.statusCode, 200, response.body);
  return response.json<T>();
};
const ranks = async (allianceId: string) =>
  (await getAlliance(allianceId)).members.map(({ userId, role }) => [userId, role]);
const told = async (userId: string) =>
  (await getDb().select().from(logbookEntries).where(eq(logbookEntries.userId, userId)))
    .map((entry) => entry.summary)
    .filter((summary) => summary.includes('operator') || summary.includes('now founder'));

test('a rename follows the rules of the founding, and every member is told', async () => {
  const founder = await addUser();
  const alliance = await found(founder.id);
  const member = await addMember(alliance.id, 1);
  const other = await found((await addUser()).id);

  assert.equal((await rename(alliance.id, 'X', 'Fine name')).status, 400);
  assert.equal((await rename(alliance.id, alliance.tag, 'ab')).status, 400);
  assert.equal((await rename(alliance.id, alliance.tag, alliance.name)).status, 400);
  assert.equal((await rename(alliance.id, other.tag.toLowerCase(), 'Fine name')).status, 409);
  assert.equal((await rename(alliance.id, alliance.tag, other.name.toUpperCase())).status, 409);
  assert.equal((await rename(randomUUID(), 'OK', 'Fine name')).status, 404);
  assert.deepEqual((await get<AdminAlliance>(`/alliances/${alliance.id}`)).actions, []);

  const tag = `R${unique()}`;
  const name = `Renamed ${unique()}`;
  assert.equal((await rename(alliance.id, ` ${tag} `, name)).status, 204);
  const { profile, actions } = await get<AdminAlliance>(`/alliances/${alliance.id}`);
  assert.deepEqual([profile.tag, profile.name], [tag, name]);
  assert.deepEqual(
    actions.map((entry) => [entry.action, entry.alliance, entry.previousName, entry.player]),
    [['rename_alliance', `[${tag}] ${name}`, alliance.label, null]]
  );
  for (const { id } of [founder, member]) {
    assert.deepEqual(await told(id), [
      `The operator renamed your alliance ${alliance.label} to [${tag}] ${name}`,
    ]);
  }
});

test('a player is added despite the waiting time and the member limit', async () => {
  const alliance = await found((await addUser()).id);
  for (let i = 0; i < 20; i += 1) await addMember(alliance.id, 1);
  const elsewhere = await found((await addUser()).id);
  const player = await addUser();
  await applyToAlliance(player.id, elsewhere.id, 'Hello');
  await getDb().update(users).set({ allianceLeftAt: new Date() }).where(eq(users.id, player.id));

  assert.equal((await add(alliance.id, ` ${player.username.toUpperCase()} `)).status, 204);
  const mine = await getMyAlliance(player.id);
  assert.deepEqual([mine.alliance?.id, mine.role, mine.requests], [alliance.id, 'member', []]);
  assert.deepEqual(await told(player.id), [`The operator added you to ${alliance.label}`]);
  const { actions } = await get<AdminPlayerAccount>(`/players/${player.id}/account`);
  assert.deepEqual(
    actions.map((entry) => [entry.action, entry.alliance, entry.reason]),
    [['add_member', alliance.label, null]]
  );

  assert.match((await add(alliance.id, player.username)).message, /in this alliance already/);
  const refused = await add(elsewhere.id, player.username);
  assert.equal(refused.status, 400);
  assert.ok(refused.message.includes(alliance.label), 'names where the player is');
});

test('bots, closed and unknown accounts cannot be added', async () => {
  const alliance = await found((await addUser()).id);
  const bot = await addUser({ role: 'bot' });
  const closed = await addUser();
  await getDb().update(users).set({ status: 'inactive' }).where(eq(users.id, closed.id));
  assert.equal((await add(alliance.id, bot.username)).status, 400);
  assert.equal((await add(alliance.id, closed.username)).status, 404);
  assert.equal((await add(alliance.id, 'nobody-has-this-name')).status, 404);
  assert.equal((await ranks(alliance.id)).length, 1);
});

test('a removed member waits like after a removal by the founder', async () => {
  const founder = await addUser();
  const alliance = await found(founder.id);
  const member = await addMember(alliance.id, 1);
  assert.equal((await remove(alliance.id, member.id)).status, 204);
  const mine = await getMyAlliance(member.id);
  assert.equal(mine.alliance, null);
  assert.ok(mine.joinBlockedUntil);
  assert.deepEqual(await told(member.id), [`The operator removed you from ${alliance.label}`]);
  assert.deepEqual(await ranks(alliance.id), [[founder.id, 'founder']]);
  assert.equal((await remove(alliance.id, member.id)).status, 404);
});

test('a removed founder is followed by the longest-serving officer', async () => {
  const founder = await addUser();
  const alliance = await found(founder.id);
  const oldest = await addMember(alliance.id, 30);
  const newer = await addMember(alliance.id, 10, 'officer');
  const officer = await addMember(alliance.id, 20, 'officer');
  assert.equal((await remove(alliance.id, founder.id)).status, 204);
  assert.deepEqual(await ranks(alliance.id), [
    [officer.id, 'founder'],
    [newer.id, 'officer'],
    [oldest.id, 'member'],
  ]);
  assert.deepEqual(await told(officer.id), [`You are now founder of ${alliance.label}`]);
});

test('without its last member an alliance ends, and the log still names it', async () => {
  const founder = await addUser();
  const alliance = await found(founder.id);
  assert.equal((await remove(alliance.id, founder.id)).status, 204);
  const left = await getDb().select().from(alliances).where(eq(alliances.id, alliance.id));
  assert.deepEqual(left, []);
  const { actions } = await get<AdminPlayerAccount>(`/players/${founder.id}/account`);
  assert.deepEqual(
    actions.map((entry) => [entry.action, entry.alliance]),
    [['remove_member', alliance.label]]
  );
});

test('a player added to two alliances at the same moment ends up in one', async () => {
  const homes = await Promise.all([found((await addUser()).id), found((await addUser()).id)]);
  const player = await addUser();
  const results = await Promise.allSettled(
    homes.map((home) =>
      applyAllianceAction(adminId, home.id, { action: 'add_member', username: player.username })
    )
  );
  const failed = results.filter((result) => result.status === 'rejected');
  assert.equal(failed.length, 1);
  assert.ok([ErrorCode.INVALID_INPUT, ErrorCode.VALIDATION_ERROR].includes(failed[0]!.reason.code));
  assert.equal((await told(player.id)).length, 1);
});

test('a description is changed or removed, and every member is told', async () => {
  const founder = await addUser();
  const alliance = await found(founder.id);
  const member = await addMember(alliance.id, 1);
  const describe = (description: string) =>
    act(alliance.id, { action: 'set_description', description });
  assert.equal((await describe('  ')).status, 400, 'it is empty already');
  assert.equal((await describe('x'.repeat(2_001))).status, 400);
  assert.equal((await describe(' Friendly traders ')).status, 204);
  assert.equal((await getAlliance(alliance.id)).description, 'Friendly traders');
  assert.equal((await describe('')).status, 204);
  assert.equal((await getAlliance(alliance.id)).description, '');
  for (const { id } of [founder, member]) {
    assert.deepEqual((await told(id)).sort(), [
      `The operator changed the description of ${alliance.label}`,
      `The operator removed the description of ${alliance.label}`,
    ]);
  }
});

test('a member becomes founder, and the one until now stays as an officer', async () => {
  const founder = await addUser();
  const alliance = await found(founder.id);
  await addMember(alliance.id, 5, 'officer');
  const member = await addMember(alliance.id, 1);
  const appoint = (userId: string) => act(alliance.id, { action: 'set_founder', userId });
  assert.equal((await appoint(founder.id)).status, 400);
  assert.equal((await appoint((await addUser()).id)).status, 404);
  assert.equal((await appoint(member.id)).status, 204);
  const roles = new Map(
    (await getAlliance(alliance.id)).members.map(({ userId, role }) => [userId, role])
  );
  assert.equal(roles.get(member.id), 'founder');
  assert.equal(roles.get(founder.id), 'officer');
  assert.deepEqual(await told(member.id), [
    `The operator made you the founder of ${alliance.label}`,
  ]);
  assert.equal((await told(founder.id)).length, 1);
  const { actions } = await get<AdminAlliance>(`/alliances/${alliance.id}`);
  assert.deepEqual(
    actions.map((entry) => [entry.action, entry.player?.id]),
    [['set_founder', member.id]]
  );
});

test('a disbanded alliance is gone for all, who may join another one at once', async () => {
  const founder = await addUser();
  const alliance = await found(founder.id);
  const member = await addMember(alliance.id, 1);
  const disband = () => act(alliance.id, { action: 'disband_alliance' });
  assert.equal((await disband()).status, 204);
  assert.equal((await disband()).status, 404);
  for (const { id } of [founder, member]) {
    assert.deepEqual(await told(id), [`The operator disbanded ${alliance.label}`]);
    assert.equal((await getMyAlliance(id)).alliance, null);
  }
  const next = await found(founder.id);
  await applyToAlliance(member.id, next.id, 'Hello again');
  const { actions } = await get<AdminActionPage>('/actions?limit=5');
  const entry = actions.find(
    ({ action, alliance: name }) => action === 'disband_alliance' && name === alliance.label
  );
  assert.deepEqual([entry?.allianceId, entry?.player], [null, null]);
});

test('without its log entry an alliance stays as it was', async () => {
  const founder = await addUser();
  const alliance = await found(founder.id);
  // No such admin, so the entry breaks its foreign key.
  await assert.rejects(
    applyAllianceAction(randomUUID(), alliance.id, { action: 'remove_member', userId: founder.id })
  );
  assert.deepEqual(await ranks(alliance.id), [[founder.id, 'founder']]);
  assert.deepEqual(await told(founder.id), []);
});
