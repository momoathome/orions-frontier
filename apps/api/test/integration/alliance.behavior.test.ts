import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import { AppError } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { allianceMembers, allianceRequests } from '../../src/lib/db/schema/alliances.js';
import { combatMissions } from '../../src/lib/db/schema/combat-missions.js';
import { logbookEntries } from '../../src/lib/db/schema/logbook-entries.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { users } from '../../src/lib/db/schema/users.js';
import {
  acceptRequest,
  applyToAlliance,
  createAlliance,
  createAlliancePost,
  getAlliance,
  getAllianceBoard,
  getMyAlliance,
  removeAllianceMember,
  setAllianceRole,
} from '../../src/services/alliance/index.js';
import {
  getAttackForecast,
  getUserCombatReport,
  getUserCombatReports,
  startAttack,
} from '../../src/services/combat/combat.js';
import { recordLogbookEvents } from '../../src/services/logbook/index.js';
import { getRanking } from '../../src/services/ranking/index.js';
import { settleTripArrival } from '../../src/services/transport/trip-arrivals.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
} from '../helpers/fixtures.js';

const userIds: string[] = [];
const sectorIds: string[] = [];
const DAY = 24 * 60 * 60 * 1_000;
const oldDate = new Date(Date.now() - 48 * 60 * 60 * 1_000);

async function player(overrides: Parameters<typeof createTestUser>[0] = {}) {
  const user = await createTestUser({ createdAt: oldDate, ...overrides });
  userIds.push(user.id);
  return user;
}

const rejects = (promise: Promise<unknown>, message: RegExp) =>
  assert.rejects(
    promise,
    (error: unknown) => error instanceof AppError && message.test(error.message)
  );

const uniqueTag = () => `T${Math.random().toString(36).slice(2, 6)}`;

async function allianceOf(founderId: string) {
  const tag = uniqueTag();
  const state = await createAlliance(founderId, { tag, name: `Alliance ${tag}` });
  return { id: state.alliance!.id, tag };
}

async function join(allianceId: string, userId: string, officerId: string) {
  await applyToAlliance(userId, allianceId, '');
  const mine = await getMyAlliance(officerId);
  const request = mine.requests.find((r) => r.userId === userId)!;
  await acceptRequest(officerId, request.id);
}

before(async () => {
  await runMigrations();
  await initDb();
});

after(async () => {
  await deleteTestData({ userIds, sectorIds });
  await closeDb();
});

test('tag and name are unique regardless of case, and a member cannot found again', async () => {
  const [a, b] = [await player(), await player()];
  const { tag } = await allianceOf(a.id);
  await rejects(createAlliance(b.id, { tag: tag.toLowerCase(), name: 'Other' }), /already taken/);
  await rejects(createAlliance(a.id, { tag: uniqueTag(), name: 'Second' }), /already in/);
  await rejects(createAlliance(b.id, { tag: 'X', name: 'Valid name' }), /Tag must be/);
});

test('two officers accepting the last free place: exactly one player joins', async () => {
  const founder = await player();
  const officer = await player();
  const alliance = await allianceOf(founder.id);
  await join(alliance.id, officer.id, founder.id);
  await setAllianceRole(founder.id, alliance.id, officer.id, 'officer');
  // Fill up to one free place (limit 20): founder, officer and 17 more.
  const now = new Date();
  for (let i = 0; i < 17; i += 1) {
    const filler = await player();
    await getDb()
      .insert(allianceMembers)
      .values({ userId: filler.id, allianceId: alliance.id, role: 'member', joinedAt: now });
  }
  const [x, y] = [await player(), await player()];
  await applyToAlliance(x.id, alliance.id, '');
  await applyToAlliance(y.id, alliance.id, '');
  const requests = (await getMyAlliance(founder.id)).requests;
  const rx = requests.find((r) => r.userId === x.id)!;
  const ry = requests.find((r) => r.userId === y.id)!;

  const results = await Promise.allSettled([
    acceptRequest(founder.id, rx.id),
    acceptRequest(officer.id, ry.id),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const reasons = results.flatMap((r) => (r.status === 'rejected' ? [String(r.reason)] : []));
  assert.match(reasons[0] ?? '', /full/);
  assert.equal((await getAlliance(alliance.id)).members.length, 20);
});

test('accepting removes the other requests; expired requests are hidden and cannot be accepted', async () => {
  const [f1, f2, applicant] = [await player(), await player(), await player()];
  const first = await allianceOf(f1.id);
  const second = await allianceOf(f2.id);
  await applyToAlliance(applicant.id, first.id, '');
  await applyToAlliance(applicant.id, second.id, '');

  const stale = (await getMyAlliance(f2.id)).requests[0]!;
  await getDb()
    .update(allianceRequests)
    .set({ expiresAt: new Date(Date.now() - 1_000) })
    .where(eq(allianceRequests.id, stale.id));
  assert.equal((await getMyAlliance(f2.id)).requests.length, 0);
  await rejects(acceptRequest(f2.id, stale.id), /expired/);

  const open = (await getMyAlliance(f1.id)).requests[0]!;
  await acceptRequest(f1.id, open.id);
  const rows = await getDb()
    .select()
    .from(allianceRequests)
    .where(eq(allianceRequests.userId, applicant.id));
  assert.equal(rows.length, 0);
});

test('ranks: no kicking up, founder hands over before leaving, leaving starts the cooldown', async () => {
  const [founder, officer, member] = [await player(), await player(), await player()];
  const alliance = await allianceOf(founder.id);
  await join(alliance.id, officer.id, founder.id);
  await join(alliance.id, member.id, founder.id);
  await setAllianceRole(founder.id, alliance.id, officer.id, 'officer');

  await rejects(removeAllianceMember(member.id, alliance.id, officer.id), /rank/);
  await rejects(removeAllianceMember(officer.id, alliance.id, founder.id), /rank/);
  await rejects(removeAllianceMember(founder.id, alliance.id, founder.id), /Hand over/);

  await removeAllianceMember(officer.id, alliance.id, member.id);
  const kicked = await getMyAlliance(member.id);
  assert.equal(kicked.alliance, null);
  assert.ok(kicked.joinBlockedUntil);
  await rejects(applyToAlliance(member.id, alliance.id, ''), /less than 24 hours/);

  await setAllianceRole(founder.id, alliance.id, officer.id, 'founder');
  const roles = (await getAlliance(alliance.id)).members.map((m) => [m.userId, m.role]);
  assert.deepEqual(roles, [
    [officer.id, 'founder'],
    [founder.id, 'officer'],
  ]);
});

test('an inactive founder is replaced by the longest-serving active officer, once', async () => {
  const [founder, early, late] = [await player(), await player(), await player()];
  const alliance = await allianceOf(founder.id);
  await join(alliance.id, early.id, founder.id);
  await join(alliance.id, late.id, founder.id);
  await setAllianceRole(founder.id, alliance.id, late.id, 'officer');
  const now = new Date();
  await getDb()
    .update(users)
    .set({ lastSeenAt: new Date(now.getTime() - 15 * DAY) })
    .where(eq(users.id, founder.id));
  await getDb().update(users).set({ lastSeenAt: now }).where(eq(users.id, late.id));
  await getDb().update(users).set({ lastSeenAt: now }).where(eq(users.id, early.id));

  // The officer outranks the earlier member.
  const [a, b] = await Promise.all([getAlliance(alliance.id, now), getAlliance(alliance.id, now)]);
  for (const profile of [a, b]) {
    assert.equal(profile.members.find((m) => m.role === 'founder')?.userId, late.id);
  }
  const entries = await getDb()
    .select()
    .from(logbookEntries)
    .where(and(eq(logbookEntries.userId, late.id), eq(logbookEntries.type, 'alliance')));
  assert.equal(entries.filter((e) => e.summary.startsWith('You are now founder')).length, 1);
});

test('allies cannot attack each other; an attack in flight turns back on arrival', async () => {
  const [attacker, defender] = [await player(), await player()];
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const [attackerStation, defenderStation] = await Promise.all([
    createTestStation({ userId: attacker.id, sectorId: sector.id, name: 'A' }),
    createTestStation({ userId: defender.id, sectorId: sector.id, name: 'D', x: 1 }),
  ]);
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId: attackerStation.id, spacecraftKey: 'merlin', amount: 3 });
  const attack = {
    userId: attacker.id,
    stationId: attackerStation.id,
    targetStationId: defenderStation.id,
    fleet: { merlin: 3 },
  };

  // In flight first, then the two join one alliance.
  const started = await startAttack(attack);
  const alliance = await allianceOf(defender.id);
  await join(alliance.id, attacker.id, defender.id);

  await rejects(startAttack(attack), /member of your alliance/);
  await rejects(getAttackForecast(attack), /member of your alliance/);

  const [mission] = await getDb()
    .select()
    .from(combatMissions)
    .where(eq(combatMissions.id, started.id));
  const [outbound] = await getDb()
    .select()
    .from(spacecraftTrips)
    .where(eq(spacecraftTrips.id, mission!.outboundTripId));
  const arrival = await settleTripArrival(outbound!);
  assert.equal(arrival.settled, true);
  await recordLogbookEvents(arrival.events);

  const [resolved] = await getDb()
    .select()
    .from(combatMissions)
    .where(eq(combatMissions.id, started.id));
  assert.equal(resolved!.winner, null);
  assert.equal(resolved!.attackerLosses + resolved!.defenderLosses, 0);
  const [entry] = await getDb()
    .select()
    .from(logbookEntries)
    .where(and(eq(logbookEntries.userId, attacker.id), eq(logbookEntries.type, 'combat_resolved')));
  assert.match(entry!.summary, /now an ally/);
});

test('the alliance shares incoming attacks, reports and board only during membership', async () => {
  const [founder, member, outsider] = [await player(), await player(), await player()];
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const [targetStation, outsiderStation] = await Promise.all([
    createTestStation({ userId: founder.id, sectorId: sector.id, name: 'F' }),
    createTestStation({ userId: outsider.id, sectorId: sector.id, name: 'O', x: 1 }),
  ]);
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId: outsiderStation.id, spacecraftKey: 'merlin', amount: 2 });
  const alliance = await allianceOf(founder.id);
  await join(alliance.id, member.id, founder.id);

  const attack = await startAttack({
    userId: outsider.id,
    stationId: outsiderStation.id,
    targetStationId: targetStation.id,
    fleet: { merlin: 2 },
  });
  // The ally sees the founder's view: target and arrival, the attacker hidden without Signature Analysis.
  const shared = await getUserCombatReport(member.id, attack.id);
  assert.equal(shared.side, 'defender');
  assert.equal(shared.status, 'traveling');
  assert.equal(shared.attacker, null);
  assert.equal(shared.attackerFleet, null);
  assert.ok((await getUserCombatReports(member.id)).some((r) => r.id === attack.id));

  await createAlliancePost(founder.id, alliance.id, { body: 'Hold the line', circular: true });
  await rejects(
    createAlliancePost(founder.id, alliance.id, { body: 'Again', circular: true }),
    /once per hour|one circular/i
  );
  await rejects(
    createAlliancePost(member.id, alliance.id, { body: 'Me too', circular: true }),
    /rank/
  );
  assert.equal((await getAllianceBoard(member.id, alliance.id))[0]?.body, 'Hold the line');
  const circulars = await getDb()
    .select()
    .from(logbookEntries)
    .where(and(eq(logbookEntries.userId, member.id), eq(logbookEntries.type, 'alliance')));
  assert.ok(circulars.some((e) => e.summary.includes('Hold the line')));

  // A newcomer sees nothing from before joining.
  const newcomer = await player();
  await join(alliance.id, newcomer.id, founder.id);
  await rejects(getUserCombatReport(newcomer.id, attack.id), /not found/);

  await removeAllianceMember(founder.id, alliance.id, member.id);
  await rejects(getUserCombatReport(member.id, attack.id), /not found/);
  assert.ok(!(await getUserCombatReports(member.id)).some((r) => r.id === attack.id));
  await rejects(getAllianceBoard(member.id, alliance.id), /not found/);
});

test("the alliance ranking sums the members' Influence and ranks by the sum", async () => {
  const [a, b] = [await player(), await player()];
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  await createTestStation({ userId: a.id, sectorId: sector.id, name: 'A' });
  await createTestStation({ userId: b.id, sectorId: sector.id, name: 'B', x: 1 });
  const alliance = await allianceOf(a.id);
  await join(alliance.id, b.id, a.id);

  const ranking = await getRanking(a.id, 100);
  const row = ranking.alliances.find((entry) => entry.allianceId === alliance.id);
  const influence = (ranking.me?.influence ?? 0) + ((await getRanking(b.id, 1)).me?.influence ?? 0);
  assert.equal(row?.members, 2);
  assert.equal(row.influence, influence);
  assert.equal(row.averageInfluence, Math.round(influence / 2));
  assert.equal(row.tag, alliance.tag);

  // The member list carries the own alliance even outside the top `limit`, sorted by Influence.
  const own = (await getRanking(b.id, 0)).myAlliance;
  assert.deepEqual(own?.entry, row);
  assert.deepEqual(own.members.map((m) => m.userId).sort(), [a.id, b.id].sort());
  assert.ok(own.members[0]!.influence >= own.members[1]!.influence);
  assert.ok(own.members.every((m) => !('breakdown' in m)));
});

test('many circulars at once do not exhaust the connection pool: exactly one is posted', async () => {
  const founder = await player();
  const alliance = await allianceOf(founder.id);
  // More than the pool has connections; each waits for the alliance lock while holding one.
  const results = await Promise.allSettled(
    Array.from({ length: 15 }, () =>
      createAlliancePost(founder.id, alliance.id, { body: 'All hands', circular: true })
    )
  );
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  for (const result of results) {
    if (result.status === 'rejected') assert.match(String(result.reason), /one circular/i);
  }
});
