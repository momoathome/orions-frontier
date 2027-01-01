import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import type {
  AdminHistoryEntry,
  AdminPlayer,
  AdminPlayerAccount,
  AdminPlayerEmpire,
  AdminPlayerPage,
  AdminPlayerProgress,
  AdminPlayerSearch,
} from '@orions-frontier/shared';
import { onboardingMissionKeys } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { combatMissions } from '../../src/lib/db/schema/combat-missions.js';
import { logbookEntries } from '../../src/lib/db/schema/logbook-entries.js';
import { playerActivity } from '../../src/lib/db/schema/player-activity.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { userAchievements } from '../../src/lib/db/schema/user-achievements.js';
import { userOnboarding } from '../../src/lib/db/schema/user-onboarding.js';
import { users } from '../../src/lib/db/schema/users.js';
import { searchPlayersAt } from '../../src/services/admin/players.js';
import { createAlliance, createAlliancePost } from '../../src/services/alliance/index.js';
import { sendMessage } from '../../src/services/messages/index.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  setTestResources,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const app = await buildTestApp();
const userIds: string[] = [];
const sectorIds: string[] = [];
/** In every name of this file, so the other players of the shared database stay out. */
const tag = randomUUID().slice(0, 8);
let admin: Record<string, string>;
let adminId: string;

const now = new Date();
const ago = (days: number, minutes = 0) =>
  new Date(now.getTime() - days * 86_400_000 - minutes * 60_000);
const dayAgo = (days: number) => ago(days).toISOString().slice(0, 10);

const addUser = async (name: string, overrides: Parameters<typeof createTestUser>[0] = {}) => {
  const user = await createTestUser({
    username: `${name}-${tag}`,
    email: `mail-${name}-${tag}@example.test`,
    ...overrides,
  });
  userIds.push(user.id);
  return user.id;
};

before(async () => {
  await runMigrations();
  await initDb();
  // Without the tag: the admin is a player too and would turn up in every search.
  adminId = (await createTestUser({ role: 'admin' })).id;
  userIds.push(adminId);
  admin = authHeaders(app, adminId);
});
after(async () => {
  await deleteTestData({ userIds, sectorIds });
  await app.close();
  await closeDb();
});

const search = async (request: Partial<AdminPlayerSearch> = {}) => {
  const page = await searchPlayersAt(
    {
      text: tag,
      sort: 'name',
      descending: false,
      filters: {},
      limit: 100,
      offset: 0,
      ...request,
    },
    now
  );
  return { ...page, names: page.players.map(({ name }) => name.replace(`-${tag}`, '')) };
};

const addStation = async (userId: string) => {
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  return createTestStation({ userId, sectorId: sector.id });
};

/** A battle that was fought at `at`. */
const addBattle = async (
  attacker: { userId: string; stationId: string },
  defenderStationId: string,
  at: Date
) => {
  const [ships] = await getDb()
    .select()
    .from(stationSpacecrafts)
    .where(eq(stationSpacecrafts.stationId, attacker.stationId))
    .limit(1);
  const [trip] = await getDb()
    .insert(spacecraftTrips)
    .values({
      stationSpacecraftId: ships!.id,
      groupSize: 1,
      fromType: 'station',
      fromId: attacker.stationId,
      toType: 'station',
      toId: defenderStationId,
      departedAt: new Date(at.getTime() - 3_600_000),
      arrivesAt: at,
      purpose: 'combat',
      status: 'arrived',
    })
    .returning();
  const [mission] = await getDb()
    .insert(combatMissions)
    .values({
      userId: attacker.userId,
      attackerStationId: attacker.stationId,
      defenderStationId,
      outboundTripId: trip!.id,
      attackerFleet: { wasp: 1 },
      attackerAmount: 1,
      winner: 'attacker',
      status: 'resolved',
    })
    .returning();
  return mission!.id;
};

test('the list searches, sorts, pages and filters players only', async () => {
  const claim = (userId: string, count: number, claimedAt: Date) =>
    getDb()
      .insert(userOnboarding)
      .values(
        onboardingMissionKeys
          .slice(0, count)
          .map((missionKey) => ({ userId, missionKey, claimedAt, skipped: false }))
      );
  const finished = onboardingMissionKeys.length;

  // New: signed up on the first of the last 7 days, or the day before.
  const newIn = await addUser('newIn', { createdAt: ago(6), lastSeenAt: ago(0) });
  const newOut = await addUser('newOut', { createdAt: ago(7), lastSeenAt: ago(0) });
  await claim(newIn, 1, ago(0));
  await claim(newOut, 2, ago(0));
  // Gone: by the last visit, or by the signup of someone who never came back.
  const goneIn = await addUser('goneIn', { createdAt: ago(40), lastSeenAt: ago(7, 1) });
  const goneOut = await addUser('goneOut', { createdAt: ago(40), lastSeenAt: ago(7, -1) });
  const never = await addUser('never', { createdAt: ago(20), status: 'banned' });
  for (const id of [goneIn, goneOut, never]) await claim(id, finished, ago(15));
  // Stuck: three days without a claim.
  const stuckIn = await addUser('stuckIn', { createdAt: ago(10), lastSeenAt: ago(0) });
  const stuckOut = await addUser('stuckOut', { createdAt: ago(10), lastSeenAt: ago(0) });
  await claim(stuckIn, 3, ago(3));
  await claim(stuckOut, 3, ago(3, -1));
  await addUser('hidden', {
    createdAt: ago(10),
    lastSeenAt: ago(0),
    onboardingHiddenAt: ago(9),
  });
  // Attacked and gone: a battle at most 7 days around the last visit.
  const attackedIn = await addUser('attackedIn', { createdAt: ago(60), lastSeenAt: ago(30) });
  const attackedOut = await addUser('attackedOut', { createdAt: ago(60), lastSeenAt: ago(30) });
  await claim(attackedIn, finished, ago(50));
  await claim(attackedOut, finished, ago(50));
  const [home, out, bully] = [
    await addStation(attackedIn),
    await addStation(attackedOut),
    await addStation(newIn),
  ];
  const attacker = { userId: newIn, stationId: bully.id };
  await addBattle(attacker, home.id, ago(23, 1));
  await addBattle(attacker, out.id, ago(23, -1));

  await addUser('robot', { role: 'bot' });
  await addUser('closed', { status: 'inactive' });
  await createAlliance(newOut, { tag: tag.slice(0, 4), name: `Alliance ${tag}` });
  await getDb()
    .insert(playerActivity)
    .values([
      { userId: newIn, day: dayAgo(0) },
      { userId: newIn, day: dayAgo(1) },
      { userId: newOut, day: dayAgo(6) },
      { userId: stuckIn, day: dayAgo(7) },
      { userId: stuckIn, day: dayAgo(90) },
    ]);

  const everyone = [
    'attackedIn',
    'attackedOut',
    'goneIn',
    'goneOut',
    'hidden',
    'never',
    'newIn',
    'newOut',
    'stuckIn',
    'stuckOut',
  ];
  const all = await search();
  assert.deepEqual(all.names, everyone, 'no bot, admin or closed account');
  assert.equal(all.total, everyone.length);
  assert.ok(!JSON.stringify(all).includes('mail-'), 'no email address');
  const row = all.players.find(({ id }) => id === newIn);
  assert.deepEqual(row, {
    id: newIn,
    name: `newIn-${tag}`,
    status: 'active',
    signedUpAt: ago(6).toISOString(),
    lastVisitAt: now.toISOString(),
    activeDays: 2,
    influence: row?.influence,
    stations: 1,
    allianceTag: null,
    mission: onboardingMissionKeys[1],
  });
  assert.ok((row.influence ?? 0) > 0);
  assert.equal(all.players.find(({ id }) => id === stuckIn)?.activeDays, 1, 'of the last 90 days');

  assert.deepEqual((await search({ text: `UCKI` })).names.includes('stuckIn'), true);
  assert.deepEqual((await search({ text: `MAIL-stuckin-${tag}` })).names, ['stuckIn']);
  assert.equal((await search({ text: '%' })).total, 0);
  assert.equal((await search({ text: `new__-${tag}` })).total, 0);

  // Missing values come last in both directions.
  const ends = async (sort: AdminPlayerSearch['sort']) => {
    const up = (await search({ sort })).names;
    const down = (await search({ sort, descending: true })).names;
    assert.equal(new Set(up).size, everyone.length);
    assert.equal(new Set(down).size, everyone.length);
    return { up, down };
  };
  const name = await ends('name');
  assert.deepEqual(name.down, [...name.up].reverse());
  const signup = await ends('signedUpAt');
  assert.deepEqual([signup.up.at(-1), signup.down[0]], ['newIn', 'newIn']);
  const visit = await ends('lastVisitAt');
  assert.deepEqual([visit.up.at(-1), visit.down.at(-1)], ['never', 'never']);
  assert.equal(visit.down.at(-2)?.startsWith('attacked'), true);
  assert.equal((await ends('activeDays')).down[0], 'newIn');
  const influence = await ends('influence');
  assert.equal(influence.up.slice(0, 3).includes('newIn'), true);
  assert.equal(influence.down.slice(0, 3).includes('newIn'), true);
  assert.equal((await ends('stations')).down.slice(0, 3).includes('newIn'), true);
  const alliance = await ends('allianceTag');
  assert.deepEqual([alliance.up[0], alliance.down[0]], ['newOut', 'newOut']);
  const mission = await ends('mission');
  assert.deepEqual([mission.up[0], mission.up.at(-1)], ['newIn', 'hidden']);

  // Seven players without a station share one influence.
  const paged = [];
  for (let offset = 0; offset < everyone.length; offset += 3) {
    paged.push(...(await search({ sort: 'influence', limit: 3, offset })).names);
  }
  assert.deepEqual(paged.sort(), [...everyone].sort());

  const filtered = async (filters: AdminPlayerSearch['filters']) =>
    (await search({ filters })).names;
  assert.deepEqual(await filtered({ signedUpWithin: 7 }), ['newIn']);
  assert.deepEqual(await filtered({ situation: 'gone' }), [
    'attackedIn',
    'attackedOut',
    'goneIn',
    'never',
  ]);
  assert.deepEqual(await filtered({ situation: 'stuck' }), ['stuckIn']);
  assert.deepEqual(await filtered({ situation: 'attacked' }), ['attackedIn']);
  assert.deepEqual(await filtered({ activeWithin: 1 }), ['newIn']);
  assert.deepEqual(await filtered({ activeWithin: 7 }), ['newIn', 'newOut']);
  assert.deepEqual(await filtered({ mission: 'hidden' }), ['hidden']);
  assert.deepEqual(await filtered({ mission: onboardingMissionKeys[2] }), ['newOut']);
  assert.deepEqual(await filtered({ signedUpWithin: 7, situation: 'gone' }), []);
  const monday = new Date(ago(40));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  assert.deepEqual(await filtered({ signupWeek: monday.toISOString().slice(0, 10) }), [
    'goneIn',
    'goneOut',
  ]);

  const answer = await app.inject({
    method: 'POST',
    url: '/api/admin/players/search',
    headers: admin,
    payload: { text: tag, sort: 'name', descending: false, filters: {}, limit: 2, offset: 8 },
  });
  assert.equal(answer.statusCode, 200);
  const page = answer.json<AdminPlayerPage>();
  assert.deepEqual([page.total, page.players.length], [10, 2]);
});

const TABS = ['', '/progress', '/empire', '/history', '/account'];
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- names the answer, like `json<T>()`.
const getTab = <T>(userId: string, tab: string) =>
  app.inject({ url: `/api/admin/players/${userId}${tab}`, headers: admin }).then((response) => {
    assert.equal(response.statusCode, 200, `${tab}: ${response.body}`);
    return { data: response.json<T>(), body: response.body };
  });

test('a player page shows everything but private words, and changes nothing', async () => {
  const lastSeenAt = ago(2);
  const userId = await addUser('subject', { createdAt: ago(5), lastSeenAt });
  const rival = await addUser('rival');
  const bot = await addUser('machine', { role: 'bot' });
  const [station, rivalStation, botStation] = [
    await addStation(userId),
    await addStation(rival),
    await addStation(bot),
  ];
  await setTestResources(station.id, { carbon: 123 });
  const allianceTag = tag.slice(4, 8);
  const { id: allianceId } = (
    await createAlliance(userId, { tag: allianceTag, name: `Friends ${tag}` })
  ).alliance!;
  const secret = `secret-${randomUUID()}`;
  await createAlliancePost(userId, allianceId, { body: `circular ${secret}`, circular: true });
  await createAlliancePost(userId, allianceId, { body: `post ${secret}` });
  await sendMessage(rival, userId, { body: `message ${secret}` });

  const attack = await addBattle({ userId, stationId: station.id }, botStation.id, ago(1));
  const defense = await addBattle(
    { userId: rival, stationId: rivalStation.id },
    station.id,
    ago(1)
  );
  const entry = (
    type: 'combat_resolved' | 'combat_defended' | 'loot_delivered' | 'building_completed',
    id: string
  ) => ({
    userId,
    eventId: `${type}:${id}:target_reached`,
    type,
    summary: type,
    occurredAt: ago(1),
  });
  await getDb()
    .insert(logbookEntries)
    .values([
      entry('combat_resolved', attack),
      // The loot of the same battle comes home later; it is no second combat.
      { ...entry('loot_delivered', attack), occurredAt: ago(0, 30) },
      { ...entry('combat_defended', defense), occurredAt: ago(1, 5) },
      { ...entry('building_completed', randomUUID()), occurredAt: ago(1, 10) },
    ]);
  await getDb()
    .insert(userOnboarding)
    .values([
      { userId, missionKey: 'assign_miner', claimedAt: ago(4), skipped: null },
      { userId, missionKey: 'join_alliance', claimedAt: ago(3), skipped: null },
    ]);
  await getDb()
    .insert(playerActivity)
    .values({ userId, day: dayAgo(2) });
  await getDb()
    .insert(userAchievements)
    .values({ userId, achievementKey: 'phoenix', tier: 1, unlockedAt: ago(1) });
  const [ships] = await getDb()
    .select()
    .from(stationSpacecrafts)
    .where(eq(stationSpacecrafts.stationId, station.id))
    .limit(1);
  await getDb()
    .insert(spacecraftTrips)
    .values({
      stationSpacecraftId: ships!.id,
      groupSize: 4,
      fromType: 'station',
      fromId: station.id,
      toType: 'station',
      toId: rivalStation.id,
      departedAt: ago(0, 10),
      arrivesAt: ago(-1),
      purpose: 'combat',
    });
  const account = () => getDb().select().from(users).where(eq(users.id, userId));
  const [untouched] = await account();

  const head = (await getTab<AdminPlayer>(userId, '')).data;
  assert.equal(head.name, `subject-${tag}`);
  assert.deepEqual([head.stations, head.allianceTag, head.activeDays], [1, allianceTag, 1]);
  assert.equal(head.mission, 'first_delivery');

  const progress = (await getTab<AdminPlayerProgress>(userId, '/progress')).data;
  assert.deepEqual(progress.activeDays, [dayAgo(2)]);
  assert.equal(progress.signupDay, dayAgo(5));
  const states = new Map(progress.missions.map(({ key, state }) => [key, state]));
  assert.equal(states.size, onboardingMissionKeys.length);
  assert.deepEqual(
    [states.get('assign_miner'), states.get('join_alliance'), states.get('warehouse_2')],
    ['done', 'unknown', 'open']
  );
  assert.deepEqual(progress.achievements, [
    { key: 'phoenix', tier: 1, unlockedAt: ago(1).toISOString() },
  ]);

  const empire = (await getTab<AdminPlayerEmpire>(userId, '/empire')).data;
  const [shown] = empire.stations;
  assert.equal(empire.stations.length, 1);
  assert.equal(shown?.resources.find(({ key }) => key === 'carbon')?.amount, 123);
  assert.ok(shown.storageCapacity > 0 && shown.buildings.length > 0 && shown.defense.length > 0);
  assert.deepEqual(
    empire.underWay.map(({ kind, leg, ships: amount, target }) => [kind, leg, amount, target]),
    [['attack', 'out', 4, 'Test Station']]
  );

  const history = (await getTab<AdminHistoryEntry[]>(userId, '/history')).data;
  assert.ok(history.some(({ summary }) => summary === 'Circular of your alliance'));
  assert.equal(history.find(({ type }) => type === 'loot_delivered')?.combat, null);
  const combats = history.filter(({ combat }) => combat !== null).map(({ combat }) => combat);
  const stations = { attackerStation: 'Test Station', defenderStation: 'Test Station' };
  assert.deepEqual(combats, [
    {
      side: 'attacker',
      opponent: { id: bot, name: `machine-${tag}`, hasPage: false },
      ...stations,
    },
    { side: 'defender', opponent: { id: rival, name: `rival-${tag}`, hasPage: true }, ...stations },
  ]);
  const built = await getTab<AdminHistoryEntry[]>(userId, '/history?type=building_completed');
  assert.deepEqual(
    built.data.map(({ type }) => type),
    ['building_completed']
  );
  const older = await getTab<AdminHistoryEntry[]>(userId, '/history?limit=1&offset=1');
  assert.equal(older.data[0]?.id, history[1]?.id);

  const email = `mail-subject-${tag}@example.test`;
  assert.deepEqual((await getTab<AdminPlayerAccount>(userId, '/account')).data, {
    email,
    status: 'active',
    isAdmin: false,
    alliance: { id: allianceId, tag: allianceTag, name: `Friends ${tag}`, role: 'founder' },
    notifications: false,
    actions: [],
    notes: [],
  });
  for (const tab of TABS) {
    const { body } = await getTab(userId, tab);
    assert.ok(!body.includes(secret), `${tab} shows private words`);
    assert.equal(body.includes(email), tab === '/account', `${tab} and the email address`);
  }
  assert.deepEqual(await account(), [untouched], 'the visit left no trace');
});

test('the admin is a player with a page and active days', async () => {
  assert.equal((await getTab<AdminPlayerAccount>(adminId, '/account')).data.isAdmin, true);
  const { username } = (await getDb().select().from(users).where(eq(users.id, adminId)))[0]!;
  const { players } = await search({ text: username });
  assert.deepEqual(
    players.map(({ id, activeDays }) => [id, activeDays]),
    [[adminId, 1]]
  );
});

test('bots, closed accounts and unknown ids have no page', async () => {
  const ids = [
    await addUser('bot', { role: 'bot' }),
    await addUser('gone', { status: 'inactive' }),
    randomUUID(),
  ];
  for (const id of ids) {
    for (const tab of TABS) {
      const response = await app.inject({ url: `/api/admin/players/${id}${tab}`, headers: admin });
      assert.equal(response.statusCode, 404, tab);
    }
  }
});
