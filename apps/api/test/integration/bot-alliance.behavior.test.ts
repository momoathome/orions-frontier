import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { AppError, required, type BotStrength } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { botControllers } from '../../src/lib/db/schema/bot-controllers.js';
import { combatMissions, stationGarrisons } from '../../src/lib/db/schema/combat-missions.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import {
  acceptRequest,
  addMemberAsOperator,
  applyToAlliance,
  createAlliance,
  endRelation,
  getAlliance,
  getMyAlliance,
  invitePlayer,
  listAllianceRelations,
  listAlliances,
  proposeRelation,
} from '../../src/services/alliance/index.js';
import { runBotDecisionTick } from '../../src/services/bot/bot.js';
import { keepCompany } from '../../src/services/bot/company.js';
import { checkUrgentMaintenance } from '../../src/services/bot/goal-lifecycle.js';
import { loadGoalBotState } from '../../src/services/bot/goal-loader.js';
import { executeBotIntent } from '../../src/services/bot/intent.js';
import { recallAttack, startAttack } from '../../src/services/combat/index.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
} from '../helpers/fixtures.js';

const HOUR = 3_600_000;
const NOW = new Date();
const settled = new Date(NOW.getTime() - 48 * HOUR);
const userIds: string[] = [];
let sectorId = '';
/** Every test has a region of its own, out of reach of the others. */
let region = 3_000_000;

before(async () => {
  await runMigrations();
  await initDb();
  sectorId = (await createTestSector()).id;
});

after(async () => {
  await deleteTestData({ userIds, sectorIds: [sectorId] });
  await closeDb();
});

const rejects = (promise: Promise<unknown>, message: RegExp) =>
  assert.rejects(
    promise,
    (error: unknown) => error instanceof AppError && message.test(error.message)
  );

async function addPlayer(x = 0) {
  const user = await createTestUser({ createdAt: settled });
  userIds.push(user.id);
  const home = await createTestStation({ userId: user.id, sectorId, x: region + x });
  return { id: user.id, username: user.username, home };
}

async function addBot(strength: BotStrength, x = 0) {
  const user = await createTestUser({ role: 'bot', createdAt: settled });
  userIds.push(user.id);
  const home = await createTestStation({ userId: user.id, sectorId, x: region + x });
  await getDb()
    .insert(botControllers)
    .values({
      userId: user.id,
      strength,
      profile: 'warlord',
      nextDecisionAt: new Date('2100-01-01'),
    });
  return { id: user.id, username: user.username, home };
}

const tagOf = () => `B${Math.random().toString(36).slice(2, 6)}`;
const found = async (userId: string) => {
  const tag = tagOf();
  const mine = await createAlliance(userId, { tag, name: `Company ${tag}` }, NOW);
  return required(mine.alliance, 'alliance').id;
};
/** Takes an applicant in, as the founder does on the next visit. */
const join = async (founderId: string, userId: string, allianceId: string) => {
  await applyToAlliance(userId, allianceId, '', NOW);
  const { requests } = await getMyAlliance(founderId, NOW);
  await acceptRequest(
    founderId,
    required(
      requests.find((request) => request.userId === userId),
      'request'
    ).id,
    NOW
  );
};

test('bots found one alliance, with six members and one strong bot at most', async () => {
  region += 100_000;
  const founder = await addBot('weak');
  const applicants = [];
  for (const strength of ['strong', 'strong', 'weak', 'even', 'weak', 'weak', 'weak'] as const) {
    applicants.push(await addBot(strength, 100 * (applicants.length + 1)));
  }
  await keepCompany(founder.id, NOW);
  const alliance = required((await getMyAlliance(founder.id, NOW)).alliance, 'alliance');
  assert.deepEqual([alliance.bots, alliance.maxMembers], [true, 6]);

  // One after the other, so the order of the applications is certain.
  for (const [index, { id }] of applicants.entries()) {
    await keepCompany(id, new Date(NOW.getTime() + index));
    assert.equal((await getMyAlliance(id, NOW)).alliance, null, 'nobody is in before the answer');
  }
  const answeredAt = new Date(NOW.getTime() + HOUR);
  await keepCompany(founder.id, answeredAt);
  const members = (await getAlliance(alliance.id, answeredAt)).members.map((m) => m.userId);
  const [strong, secondStrong, ...others] = applicants.map(({ id }) => id);
  assert.deepEqual(new Set(members), new Set([founder.id, strong, ...others.slice(0, 4)]));
  assert.deepEqual((await getMyAlliance(founder.id, answeredAt)).requests, []);

  // Two bots are left over: too few for an alliance of their own, and the full one stays closed.
  const left = [required(secondStrong, 'strong'), required(others[4], 'weak')];
  for (const id of left) {
    await keepCompany(id, answeredAt);
    const mine = await getMyAlliance(id, answeredAt);
    assert.deepEqual([mine.alliance, mine.requests], [null, []]);
  }
  await rejects(join(founder.id, required(left[1], 'weak'), alliance.id), /full/);

  // Nothing records when a bot was last seen, and its founder role does not pass on for that.
  const monthLater = new Date(NOW.getTime() + 30 * 24 * HOUR);
  assert.equal((await getAlliance(alliance.id, monthLater)).members[0]?.userId, founder.id);
});

test('a founder nobody joined gives up after a day and applies elsewhere', async () => {
  region += 100_000;
  const [lonely, other, third] = [
    await addBot('weak'),
    await addBot('even', 9_000),
    await addBot('weak', 9_500),
  ];
  await keepCompany(lonely.id, NOW);
  const allianceOf = async (id: string, at: Date) => (await getMyAlliance(id, at)).alliance?.id;
  const alone = required(await allianceOf(lonely.id, NOW), 'alliance');
  // The others settle on an alliance of their own, so nobody is left for the first one.
  const nearby = await found(other.id);
  await join(other.id, third.id, nearby);

  const soon = new Date(NOW.getTime() + 23 * HOUR);
  await keepCompany(lonely.id, soon);
  assert.equal(await allianceOf(lonely.id, soon), alone);
  const nextDay = new Date(NOW.getTime() + 25 * HOUR);
  await keepCompany(lonely.id, nextDay);
  const mine = await getMyAlliance(lonely.id, nextDay);
  assert.equal(mine.alliance, null);
  assert.deepEqual(
    mine.requests.map(({ allianceId }) => allianceId),
    [nearby]
  );
});

test('bots and players share neither alliance nor pact, and only players declare war', async () => {
  region += 100_000;
  const [bot, freeBot] = [await addBot('even'), await addBot('weak', 20_000)];
  const [player, freePlayer] = [await addPlayer(), await addPlayer()];
  const bots = await found(bot.id);
  const players = await found(player.id);

  await rejects(applyToAlliance(freePlayer.id, bots, '', NOW), /takes only bots/);
  await rejects(applyToAlliance(freeBot.id, players, '', NOW), /Bots do not join/);
  await rejects(invitePlayer(player.id, players, freeBot.username, '', NOW), /Bots do not join/);
  await rejects(invitePlayer(bot.id, bots, freePlayer.username, '', NOW), /takes only bots/);
  const addAsOperator = (allianceId: string, username: string) =>
    getDb().transaction((tx) => addMemberAsOperator(tx, allianceId, username, NOW));
  await rejects(addAsOperator(players, freeBot.username), /Bots do not join/);
  await rejects(addAsOperator(bots, freePlayer.username), /takes only bots/);
  const marks = new Map((await listAlliances()).map((entry) => [entry.id, entry.bots]));
  assert.deepEqual([marks.get(bots), marks.get(players)], [true, false]);

  for (const kind of ['ally', 'nap'] as const) {
    await rejects(
      proposeRelation(player.id, players, { targetAllianceId: bots, kind }, NOW),
      /no pacts/
    );
  }
  await rejects(
    proposeRelation(bot.id, bots, { targetAllianceId: players, kind: 'war' }, NOW),
    /out of diplomacy/
  );

  const enemies = async () =>
    (await loadGoalBotState({ userId: bot.id, strength: 'even' }, NOW))?.alliance?.enemyIds;
  assert.deepEqual(await enemies(), new Set());
  await proposeRelation(player.id, players, { targetAllianceId: bots, kind: 'war' }, NOW);
  assert.deepEqual(await enemies(), new Set([player.id]));
  const [war] = await listAllianceRelations(player.id, players);
  await endRelation(
    player.id,
    players,
    required(war, 'war').id,
    new Date(NOW.getTime() + 49 * HOUR)
  );
  assert.deepEqual(await enemies(), new Set());
});

test('a bot helps an attacked ally through a support flight and calls the fleet home', async () => {
  region += 100_000;
  const [ally, helper, attacker] = [
    await addBot('weak'),
    await addBot('strong', 100),
    await addPlayer(9_000),
  ];
  const allianceId = await found(ally.id);
  await join(ally.id, helper.id, allianceId);
  await getDb()
    .insert(stationSpacecrafts)
    .values(
      [helper, attacker].map(({ home }) => ({
        stationId: home.id,
        spacecraftKey: 'merlin',
        amount: 40,
      }))
    );
  const helperSees = async (at: Date) =>
    required(await loadGoalBotState({ userId: helper.id, strength: 'strong' }, at), 'state');
  const garrisons = () =>
    getDb().select().from(stationGarrisons).where(eq(stationGarrisons.ownerUserId, helper.id));

  const attackAt = new Date(NOW.getTime() + 1_000);
  await startAttack({
    userId: attacker.id,
    stationId: attacker.home.id,
    targetStationId: ally.home.id,
    fleet: { merlin: 10 },
    context: undefined,
  });
  const before = await helperSees(attackAt);
  assert.deepEqual(
    before.alliance?.attacks.map(({ stationId }) => stationId),
    [ally.home.id]
  );
  // The fight is the ally's: it is no reason for fear or revenge.
  assert.deepEqual(before.combatReports, []);
  const help = await checkUrgentMaintenance(before, 'warlord');
  assert.ok(help?.type === 'success' && help.intent.type === 'start_support', help?.reason);
  await executeBotIntent(helper.id, help.intent, attackAt);
  const [sent] = await garrisons();
  assert.deepEqual([sent?.hostStationId, sent?.status], [ally.home.id, 'outbound']);

  const during = await checkUrgentMaintenance(await helperSees(attackAt), 'warlord');
  assert.ok(!(during?.type === 'success' && during.intent.type === 'start_support'));

  const [mission] = await getDb()
    .select()
    .from(combatMissions)
    .where(eq(combatMissions.userId, attacker.id));
  await recallAttack(attacker.id, required(mission, 'attack').id);
  const after = await checkUrgentMaintenance(await helperSees(attackAt), 'warlord');
  assert.ok(after?.type === 'success' && after.intent.type === 'recall_support', after?.reason);
  await executeBotIntent(helper.id, after.intent, new Date());
  assert.equal((await garrisons())[0]?.status, 'returning');
});

test('a founder that lost its last station hands the alliance on', async () => {
  region += 100_000;
  const [founder, member] = [await addBot('weak'), await addBot('even', 100)];
  const allianceId = await found(founder.id);
  await join(founder.id, member.id, allianceId);
  const db = getDb();
  await db.update(stations).set({ destroyedAt: NOW }).where(eq(stations.id, founder.home.id));
  await db
    .update(botControllers)
    .set({ nextDecisionAt: NOW })
    .where(eq(botControllers.userId, founder.id));
  await runBotDecisionTick(NOW);
  const { members } = await getAlliance(allianceId, NOW);
  assert.deepEqual(
    members.map(({ userId, role }) => [userId, role]),
    [[member.id, 'founder']]
  );
  const left = await db.select().from(botControllers).where(eq(botControllers.userId, founder.id));
  assert.equal(left.length, 0);
});
