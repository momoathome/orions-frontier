import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { and, eq, inArray, lt } from 'drizzle-orm';
import type { AdminOverview, OnboardingMissionKey } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { asteroidAssignments, asteroids } from '../../src/lib/db/schema/asteroids.js';
import { dailyStats } from '../../src/lib/db/schema/daily-stats.js';
import { activityTotals } from '../../src/lib/db/schema/player-activity.js';
import { spawnSlots } from '../../src/lib/db/schema/spawn-slots.js';
import { spacecraftTrips, type tripPurposeEnum } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import { userOnboarding } from '../../src/lib/db/schema/user-onboarding.js';
import { worldMissions } from '../../src/lib/db/schema/world-missions.js';
import { recordDailyStats } from '../../src/services/admin/index.js';
import { cached } from '../../src/services/admin/cache.js';
import { computeOverview } from '../../src/services/admin/overview.js';
import { findUserById, markUserSeen } from '../../src/services/auth/index.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const userIds: string[] = [];
const sectorIds: string[] = [];
const app = await buildTestApp();

before(async () => {
  await runMigrations();
  await initDb();
});
after(async () => {
  // No other test uses days before 2000.
  await getDb().delete(activityTotals).where(lt(activityTotals.day, '2000-01-01'));
  await getDb().delete(dailyStats).where(lt(dailyStats.day, '2000-01-01'));
  await deleteTestData({ userIds, sectorIds });
  await app.close();
  await closeDb();
});

const addUser = async (overrides: Parameters<typeof createTestUser>[0]) => {
  const user = await createTestUser(overrides);
  userIds.push(user.id);
  return user.id;
};
const june = (day: number, time = '10:00:00') =>
  new Date(`1999-06-${String(day).padStart(2, '0')}T${time}Z`);

test('key figures, activity, return rate and missions of known players', async () => {
  const signUp = async (day: number, activeOn: number[]) => {
    const id = await addUser({ createdAt: june(day) });
    for (const active of activeOn) {
      const user = await findUserById(id);
      assert.ok(user);
      await markUserSeen(user, june(active, '11:00:00'));
    }
    return id;
  };
  const [a, b, c, d, g] = [
    await signUp(3, [3, 4, 10, 16]),
    await signUp(8, [8, 9, 15]),
    await signUp(14, [14, 15]),
    await signUp(15, [15, 16]),
    await signUp(16, []),
  ];
  assert.ok(a && b);
  const closed = { status: 'inactive' as const };
  const lateLeaver = await addUser({ ...closed, createdAt: june(12), updatedAt: june(13) });
  await addUser({ ...closed, createdAt: june(4), updatedAt: june(5) });
  // What remains of the account that signed up and left first.
  await getDb()
    .insert(activityTotals)
    .values([
      { signupDay: '1999-06-04', day: '1999-06-04', players: 1 },
      { signupDay: '1999-06-04', day: '1999-06-05', players: 1 },
    ]);
  const bot = await addUser({ role: 'bot', createdAt: june(14) });
  await addUser({ role: 'admin', createdAt: june(14) });

  const claim = (
    userId: string,
    missionKey: OnboardingMissionKey,
    signup: Date,
    minutes: number,
    skipped: boolean | null
  ) => ({ userId, missionKey, skipped, claimedAt: new Date(signup.getTime() + minutes * 60_000) });
  await getDb()
    .insert(userOnboarding)
    .values([
      claim(c, 'assign_miner', june(14), 1, false),
      claim(d, 'assign_miner', june(15), 3, false),
      claim(g, 'assign_miner', june(16), 10, null),
      claim(c, 'first_delivery', june(14), 20, false),
      claim(c, 'join_alliance', june(14), 60, null),
      claim(d, 'join_alliance', june(15), 60, true),
      claim(bot, 'assign_miner', june(14), 500, false),
      claim(lateLeaver, 'assign_miner', june(12), 500, false),
    ]);

  const now = june(16, '12:00:00');
  const week = await computeOverview(7, now);
  assert.equal(week.computedAt, now.toISOString());
  assert.equal(week.firstCountedDay, '1999-06-03');
  assert.deepEqual(week.keyFigures, {
    newPlayers: { value: 5, previous: 3 },
    activeToday: { value: 2, previous: 3 },
    activeIn7Days: { value: 4, previous: 2 },
    closedAccounts: { value: 1, previous: 1 },
  });
  assert.deepEqual(
    week.activePerDay.map(({ day, players }) => [day.slice(8), players]),
    [
      ['10', 1],
      ['11', 0],
      ['12', 0],
      ['13', 0],
      ['14', 1],
      ['15', 3],
      ['16', 2],
    ]
  );

  const month = await computeOverview(30, now);
  assert.equal(month.keyFigures.newPlayers.previous, null, 'nobody counted the 30 days before');
  assert.equal(month.keyFigures.closedAccounts.previous, null);
  assert.deepEqual(month.keyFigures.activeToday, week.keyFigures.activeToday);
  assert.equal(month.activePerDay.find(({ day }) => day === '1999-06-02')?.players, null);
  assert.equal(month.activePerDay.find(({ day }) => day === '1999-06-03')?.players, 1);
  assert.equal(month.activePerDay.find(({ day }) => day === '1999-06-06')?.players, 0);

  assert.equal(week.returnRate.length, 13);
  assert.deepEqual(week.returnRate.slice(0, 3), [
    {
      week: '1999-06-14',
      signups: 4,
      // The day after 15 June is not over yet, so only the two signups of 14 June count.
      day1: { players: 2, active: 1 },
      day7: { players: 0, active: 0 },
      day30: { players: 0, active: 0 },
    },
    {
      week: '1999-06-07',
      signups: 2,
      day1: { players: 2, active: 1 },
      day7: { players: 1, active: 1 },
      day30: { players: 0, active: 0 },
    },
    {
      week: '1999-05-31',
      signups: 2,
      day1: { players: 2, active: 2 },
      day7: { players: 2, active: 1 },
      day30: { players: 0, active: 0 },
    },
  ]);

  const step = (key: OnboardingMissionKey) => week.missions.steps.find((s) => s.key === key);
  assert.equal(week.missions.players, 4, 'open players only, the admin included');
  const [first, second] = week.missions.steps;
  assert.equal(first?.key, 'assign_miner');
  assert.deepEqual(first, {
    key: 'assign_miner',
    optional: false,
    done: 3,
    skipped: 0,
    unknown: 0,
    medianSeconds: 180,
    current: 1,
  });
  assert.equal(second?.done, 1);
  assert.deepEqual([second.current, step('warehouse_2')?.current], [2, 1], 'who is at it now');
  assert.equal(week.missions.biggestLoss, second.key);
  assert.deepEqual(step('join_alliance'), {
    key: 'join_alliance',
    optional: true,
    done: 0,
    skipped: 1,
    unknown: 1,
    medianSeconds: 3_600,
    current: 0,
  });

  const quiet = await computeOverview(7, new Date('1998-06-16T12:00:00Z'));
  assert.deepEqual(quiet.keyFigures.newPlayers, { value: 0, previous: null });
  assert.equal(quiet.missions.biggestLoss, null, 'nobody was lost');
});

const flight = async (
  stationId: string,
  purpose: (typeof tripPurposeEnum.enumValues)[number],
  groupSize: number,
  overrides: Partial<typeof spacecraftTrips.$inferInsert> = {}
) => {
  const [ships] = await getDb()
    .select()
    .from(stationSpacecrafts)
    .where(eq(stationSpacecrafts.stationId, stationId))
    .limit(1);
  assert.ok(ships);
  const [trip] = await getDb()
    .insert(spacecraftTrips)
    .values({
      stationSpacecraftId: ships.id,
      groupSize,
      fromType: 'station',
      fromId: stationId,
      toType: 'station',
      toId: stationId,
      departedAt: new Date(Date.now() - 60_000),
      arrivesAt: new Date(Date.now() + 3_600_000),
      purpose,
      ...overrides,
    })
    .returning();
  return trip!;
};

interface Figures {
  [key: string]: number | Figures;
}
/** Every number by its path. */
const flat = (figures: Figures, path = ''): [string, number][] =>
  Object.entries(figures).flatMap(([key, value]) =>
    typeof value === 'number' ? [[path + key, value]] : flat(value, `${path}${key}.`)
  );
/** Every number that changed between two answers. */
function changes(before: Figures, after: Figures): Record<string, number> {
  const known = new Map(flat(before));
  return Object.fromEntries(
    flat(after)
      .map(([path, value]): [string, number] => [path, value - (known.get(path) ?? 0)])
      .filter(([, change]) => change !== 0)
  );
}
const partsOf = ({ playersOnly, botsOnly, both, neither }: AdminOverview['universe']['sectors']) =>
  playersOnly + botsOnly + both + neither;

test('universe now splits flights, asteroids and sectors, with the admin as a player', async () => {
  const before = (await computeOverview(7, new Date())).universe;

  const [player, bot, admin] = [
    await addUser({}),
    await addUser({ role: 'bot' }),
    await addUser({ role: 'admin' }),
  ];
  const [shared, adminOnly] = [await createTestSector(), await createTestSector()];
  sectorIds.push(shared.id, adminOnly.id);
  const station = (userId: string, sectorId: string) => createTestStation({ userId, sectorId });
  const [playerStation, botStation, adminStation] = [
    await station(player, shared.id),
    await station(bot, shared.id),
    await station(admin, adminOnly.id),
  ];
  const rocks = await getDb()
    .insert(asteroids)
    .values(
      (['asteroid', 'asteroid', 'asteroid', 'asteroid', 'ruin'] as const).map((kind, x) => ({
        x,
        y: 0,
        chunkX: 0,
        chunkY: 0,
        size: 'small' as const,
        kind,
        sectorId: shared.id,
      }))
    )
    .returning();
  const [both, players, admins, , ruin] = rocks.map((rock) => rock.id);
  const assign = (asteroidId: string | undefined, stationId: string) => ({
    asteroidId: asteroidId!,
    stationId,
    spacecraftKey: 'mole',
  });
  const [assignment] = await getDb()
    .insert(asteroidAssignments)
    .values([
      assign(both, playerStation.id),
      assign(both, botStation.id),
      assign(players, playerStation.id),
      assign(admins, adminStation.id),
      assign(ruin, botStation.id),
    ])
    .returning();

  await flight(playerStation.id, 'mine', 3);
  await flight(playerStation.id, 'mining_return', 2, {
    assignmentId: assignment!.id,
    departedAt: new Date(Date.now() + 600_000),
  });
  await flight(botStation.id, 'combat', 5);
  await flight(botStation.id, 'combat_return', 4);
  await flight(botStation.id, 'relocate', 1, { status: 'arrived' });
  await flight(adminStation.id, 'transport', 7);
  await getDb()
    .insert(worldMissions)
    .values(
      [
        { userId: player, originStationId: playerStation.id },
        { userId: admin, originStationId: adminStation.id },
      ].map((owner) => ({
        ...owner,
        spacecraftKey: 'voyager',
        missionType: 'expedition' as const,
        targetSectorX: 1,
        targetSectorY: 1,
        departedAt: new Date(),
        arrivesAt: new Date(Date.now() + 3_600_000),
      }))
    );

  const { universe } = await computeOverview(7, new Date());
  assert.deepEqual(changes(before, universe), {
    'flights.mining.flights.players': 1,
    'flights.mining.ships.players': 3,
    'flights.attack.flights.bots': 2,
    'flights.attack.ships.bots': 9,
    'flights.transport.flights.players': 1,
    'flights.transport.ships.players': 7,
    'flights.expedition.flights.players': 2,
    'flights.expedition.ships.players': 2,
    'asteroids.total': 4,
    'asteroids.playersOnly': 2,
    'asteroids.both': 1,
    'asteroids.neither': 1,
    'sectors.total': 2,
    'sectors.both': 1,
    'sectors.playersOnly': 1,
  });
  assert.equal(partsOf(universe.asteroids), universe.asteroids.total);
  assert.equal(partsOf(universe.sectors), universe.sectors.total);
});

test('flights that fail to settle need attention from ten failures on', async () => {
  const before = (await computeOverview(7, new Date())).attention;
  const owner = await addUser({});
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const station = await createTestStation({ userId: owner, sectorId: sector.id });
  const dueAt = new Date('1999-01-01T00:00:00Z');
  const stuck = await flight(station.id, 'transport', 1, { settleFailures: 10, arrivesAt: dueAt });
  await flight(station.id, 'transport', 1, { settleFailures: 9, arrivesAt: dueAt });
  await flight(station.id, 'transport', 1, { settleFailures: 12, status: 'arrived' });
  await getDb()
    .insert(worldMissions)
    .values({
      userId: owner,
      originStationId: station.id,
      spacecraftKey: 'voyager',
      missionType: 'expedition',
      targetSectorX: 1,
      targetSectorY: 1,
      departedAt: dueAt,
      arrivesAt: new Date('1999-01-02T00:00:00Z'),
      settleFailures: 11,
    });
  const { count, oldest } = (await computeOverview(7, new Date())).attention;
  assert.equal(count, before.count + 2);
  const mine = oldest.filter((row) => row.owner.id === owner);
  assert.deepEqual(
    mine.map(({ kind, failures }) => [kind, failures]),
    [
      ['transport', 10],
      ['expedition', 11],
    ]
  );
  assert.equal(mine[0]?.id, stuck.id);
  assert.equal(mine[0].dueAt, dueAt.toISOString());
  await getDb()
    .delete(spacecraftTrips)
    .where(and(eq(spacecraftTrips.toId, station.id), inArray(spacecraftTrips.groupSize, [1])));
});

test('two parallel writes leave one row of daily stats, and a later one changes nothing', async () => {
  const rows = () => getDb().select().from(dailyStats).where(eq(dailyStats.day, '1999-06-20'));
  await Promise.all([
    recordDailyStats(june(20, '00:10:00')),
    recordDailyStats(june(20, '00:10:01')),
  ]);
  const [row, ...more] = await rows();
  assert.ok(row);
  assert.deepEqual(more, []);
  const { asteroids: rocks, sectors, accounts, slots } = row.totals;
  assert.equal(partsOf(rocks), rocks.total);
  assert.equal(partsOf(sectors), sectors.total);

  const player = await addUser({});
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const slot = (slotIndex: number, stationId?: string) =>
    getDb()
      .insert(spawnSlots)
      .values({ slotIndex, stationId, sectorId: sector.id, x: slotIndex, y: 0 })
      .returning();
  for (const [index, userId] of [
    player,
    await addUser({ role: 'bot' }),
    await addUser({ role: 'admin' }),
  ].entries()) {
    await slot(index, (await createTestStation({ userId, sectorId: sector.id })).id);
  }
  await slot(3);
  // A colony ship on its way holds its slot.
  const [aimedAt] = await slot(4);
  const [home] = await getDb().select().from(stations).where(eq(stations.userId, player));
  await getDb()
    .insert(worldMissions)
    .values({
      userId: player,
      originStationId: home!.id,
      spacecraftKey: 'ark',
      missionType: 'colonization',
      targetSectorX: 1,
      targetSectorY: 1,
      targetSlotId: aimedAt!.id,
      departedAt: new Date(),
      arrivesAt: new Date(Date.now() + 3_600_000),
    });
  await recordDailyStats(june(20, '23:10:00'));
  assert.deepEqual(await rows(), [row]);
  await recordDailyStats(june(21));
  const [next] = await getDb().select().from(dailyStats).where(eq(dailyStats.day, '1999-06-21'));
  assert.equal(next?.totals.accounts.players, accounts.players + 2);
  assert.deepEqual(next.totals.slots, {
    free: slots.free + 1,
    taken: { players: slots.taken.players + 3, bots: slots.taken.bots + 1 },
  });
});

test('parallel requests share one computation, and a failed one is tried again', async () => {
  let runs = 0;
  const load = cached(async (key: string) => {
    const run = (runs += 1);
    await Promise.resolve();
    if (run === 1) throw new Error('database gone');
    return `${key} ${run}`;
  });
  const failed = await Promise.allSettled([load('a'), load('a')]);
  assert.deepEqual(
    failed.map(({ status }) => status),
    ['rejected', 'rejected']
  );
  assert.deepEqual(await Promise.all([load('a'), load('a'), load('b')]), ['a 2', 'a 2', 'b 3']);
});

test('the route answers for its three periods only', async () => {
  const headers = authHeaders(app, await addUser({ role: 'admin' }));
  const get = (days: number | string) =>
    app.inject({ url: `/api/admin/overview?days=${days}`, headers });
  const answer = await get(30);
  assert.equal(answer.statusCode, 200);
  assert.equal(answer.json<AdminOverview>().days, 30);
  assert.equal(
    (await get(30)).json<AdminOverview>().computedAt,
    answer.json<AdminOverview>().computedAt
  );
  assert.equal((await get(8)).statusCode, 400);
});
