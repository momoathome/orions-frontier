import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import {
  AdminPlayerTraitSchema,
  DailyTotalsSchema,
  type AdminBalancing,
  type AdminPlayerTrait,
  type ResourceMap,
} from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { combatMissions } from '../../src/lib/db/schema/combat-missions.js';
import { dailyStats } from '../../src/lib/db/schema/daily-stats.js';
import { activityTotals, playerActivity } from '../../src/lib/db/schema/player-activity.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { worldMissions } from '../../src/lib/db/schema/world-missions.js';
import { computeBalancing } from '../../src/services/admin/balancing.js';
import { recordDailyStats } from '../../src/services/admin/index.js';
import { searchPlayersAt } from '../../src/services/admin/players.js';
import { createAlliance } from '../../src/services/alliance/index.js';
import { getStationStorageCapacity } from '../../src/services/station/index.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  grantResearch,
  setTestResources,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

// Everything happens in 2003: no other test has accounts, battles or activity then.
const at = (day: string, time = '12:00:00') => new Date(`2003-${day}T${time}Z`);
const NOW = at('06-30');
const FIRST_COUNTED_DAY = '2003-03-10';

const app = await buildTestApp();
const userIds: string[] = [];
const sectorIds: string[] = [];
const tag = randomUUID().slice(0, 8);

const addUser = async (
  name: string,
  signup: Date,
  activeOn: string[] = [],
  overrides: Parameters<typeof createTestUser>[0] = {}
) => {
  const user = await createTestUser({
    username: `${name}-${tag}`,
    createdAt: signup,
    ...overrides,
  });
  userIds.push(user.id);
  for (const day of activeOn) {
    await getDb()
      .insert(playerActivity)
      .values({ userId: user.id, day: `2003-${day}` });
  }
  return user.id;
};

interface Base {
  userId: string;
  stationId: string;
}
const addStation = async (userId: string): Promise<Base> => {
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const station = await createTestStation({ userId, sectorId: sector.id });
  await setTestResources(station.id, 0);
  return { userId, stationId: station.id };
};

const fly = async (
  { stationId }: Base,
  purpose: (typeof spacecraftTrips.$inferInsert)['purpose'],
  arrivesAt: Date,
  overrides: Partial<typeof spacecraftTrips.$inferInsert> = {}
) => {
  const [ships] = await getDb()
    .select()
    .from(stationSpacecrafts)
    .where(eq(stationSpacecrafts.stationId, stationId))
    .limit(1);
  const [trip] = await getDb()
    .insert(spacecraftTrips)
    .values({
      stationSpacecraftId: ships!.id,
      groupSize: 1,
      fromType: 'station',
      fromId: stationId,
      toType: 'station',
      toId: stationId,
      departedAt: new Date(arrivesAt.getTime() - 3_600_000),
      arrivesAt,
      purpose,
      status: 'arrived',
      ...overrides,
    })
    .returning();
  return trip!.id;
};
const deliver = (base: Base, arrivesAt: Date, cargoManifest: ResourceMap) =>
  fly(base, 'mining_return', arrivesAt, { cargoManifest });

const fight = async (
  attacker: Base,
  defender: Base,
  arrivesAt: Date,
  result: Partial<typeof combatMissions.$inferInsert> = {}
) => {
  await getDb()
    .insert(combatMissions)
    .values({
      userId: attacker.userId,
      attackerStationId: attacker.stationId,
      defenderStationId: defender.stationId,
      outboundTripId: await fly(attacker, 'combat', arrivesAt),
      attackerFleet: { wasp: 1 },
      attackerAmount: 1,
      winner: 'attacker',
      status: 'resolved',
      ...result,
    });
};

before(async () => {
  await runMigrations();
  await initDb();
  await getDb()
    .insert(activityTotals)
    .values({ signupDay: FIRST_COUNTED_DAY, day: FIRST_COUNTED_DAY, players: 1 });
  await addWorld();
});
after(async () => {
  await getDb().delete(activityTotals).where(eq(activityTotals.signupDay, FIRST_COUNTED_DAY));
  await getDb().delete(dailyStats).where(eq(dailyStats.day, '2003-07-01'));
  await deleteTestData({ userIds, sectorIds });
  await app.close();
  await closeDb();
});

let bases: Record<'alice' | 'colony' | 'bob' | 'idle' | 'robot', Base>;

async function addWorld() {
  const alice = await addUser('alice', at('05-01'), ['06-25', '06-30']);
  const bob = await addUser('bob', at('06-28'), ['06-28']);
  const carol = await addUser('carol', at('06-15'), ['06-24']);
  const idle = await addUser('idle', at('05-01'), ['06-23']);
  const robot = await addUser('robot', at('05-01'), [], { role: 'bot' });
  const boss = await addUser('boss', at('05-01'), [], { role: 'admin' });
  const closed = await addUser('closed', at('05-01'), [], { status: 'inactive' });
  // Both edges of every band, without a station.
  for (const age of [0, 1, 2, 3, 4, 7, 8, 14, 15, 30, 31]) {
    const signup = new Date(NOW.getTime() - age * 86_400_000);
    await addUser(`day${age}`, signup, ['06-30']);
  }
  bases = {
    alice: await addStation(alice),
    colony: await addStation(alice),
    bob: await addStation(bob),
    idle: await addStation(idle),
    robot: await addStation(robot),
  };
  const bossBase = await addStation(boss);
  const closedBase = await addStation(closed);

  await grantResearch(alice, { ion_propulsion: 2 });
  const capacity = await getStationStorageCapacity(bases.alice.stationId);
  await setTestResources(bases.alice.stationId, {
    carbon: 1_000,
    titanium: Math.floor(capacity * 0.95) - 1,
  });
  await setTestResources(bases.colony.stationId, { carbon: 3_000 });
  await setTestResources(bases.bob.stationId, {
    carbon: 2_000,
    titanium: Math.ceil(capacity * 0.95),
  });
  await setTestResources(bases.idle.stationId, 1_000_000);

  await deliver(bases.alice, at('06-26'), { carbon: 600 });
  await deliver(bases.colony, at('06-24', '00:00:00'), { carbon: 50 });
  await deliver(bases.alice, at('06-23', '23:59:59'), { carbon: 9_999 });
  await deliver(bases.bob, at('06-29'), { carbon: 100, titanium: 10 });
  await fly(bases.bob, 'mining_return', at('06-29'), {
    cargoManifest: { carbon: 7_777 },
    status: 'traveling',
  });
  await fly(bases.alice, 'transport', at('06-25'), { warp: true });
  await fly(bases.idle, 'transport', at('06-25'), { warp: true });
  await fly(bases.bob, 'transport', at('06-23'));

  const { alice: a, bob: b } = bases;
  const lost = (attackerAmount: number, attackerLosses: number, defenderLosses: number) => ({
    attackerAmount,
    attackerLosses,
    defenderLosses,
  });
  const repelled = { winner: 'defender' as const };
  await fight(a, b, at('06-26'), lost(10, 2, 5));
  await fight(a, bases.idle, at('06-27'), { ...lost(4, 0, 3), stationDestroyed: true });
  await fight(b, a, at('06-29'), { ...lost(6, 6, 1), ...repelled });
  await fight(closedBase, bases.robot, at('06-28'), { ...lost(3, 3, 0), ...repelled });
  // The fleet left on the day before the period.
  await fight(bases.robot, a, at('06-24', '00:00:00'), lost(2, 1, 4));
  await fight(bossBase, b, at('06-28'), lost(100, 100, 100));
  await fight(a, bossBase, at('06-28'), lost(100, 100, 100));
  await fight(a, b, at('06-23', '23:59:59'), lost(100, 100, 100));
  // Turned back: the attack was sent, but nobody fought.
  await fight(bases.colony, b, at('06-28'), { ...lost(8, 0, 0), winner: null });

  await createAlliance(carol, { tag: tag.slice(0, 4), name: `Alliance ${tag}` });
  await getDb()
    .insert(worldMissions)
    .values({
      userId: bob,
      originStationId: b.stationId,
      spacecraftKey: 'voyager',
      missionType: 'expedition',
      targetSectorX: 1,
      targetSectorY: 1,
      departedAt: at('06-29'),
      arrivesAt: at('06-30', '23:00:00'),
    });
}

const about = (actual: number | null | undefined, expected: number) => {
  assert.ok(Math.abs((actual ?? NaN) - expected) < 1e-9, `${actual} is not ${expected}`);
};

test('the four groups of known accounts', async () => {
  const { answer } = await computeBalancing(7, NOW);
  const { players, bots } = answer;
  assert.equal(answer.firstCountedDay, FIRST_COUNTED_DAY);
  assert.deepEqual([players.accounts, bots.accounts], [14, 1]);

  const { carbon, titanium, astatine } = players.economy.resources;
  const capacity = await getStationStorageCapacity(bases.bob.stationId);
  assert.equal(players.economy.accounts, 2, 'active in the period and with a station');
  assert.deepEqual(carbon.held, { low: 2_500, median: 3_000, high: 3_500 });
  // Both hold 2,000 per station.
  about(carbon.fill?.median, 2_000 / capacity);
  // Alice counts 6.5 days, Bob the 2 days since the signup.
  assert.deepEqual(carbon.minedPerDay, { low: 62.5, median: 75, high: 87.5 });
  assert.deepEqual(titanium.minedPerDay, { low: 1.25, median: 2.5, high: 3.75 });
  assert.deepEqual(astatine.minedPerDay, { low: 0, median: 0, high: 0 });
  assert.deepEqual([carbon.full, titanium.full], [0, 1], '95% is full, a little less is not');
  assert.deepEqual(bots.economy.resources.carbon.held, { low: 0, median: 0, high: 0 });

  const { progress } = players;
  assert.deepEqual(
    Object.entries(progress).map(([band, { accounts }]) => [band, accounts]),
    [
      ['0_1', 2],
      ['2_3', 3],
      ['4_7', 2],
      ['8_14', 2],
      ['15_30', 3],
      ['31_up', 2],
    ]
  );
  assert.deepEqual(progress['0_1'].influence, { low: 0, median: 0, high: 0 });
  const oldest = progress['31_up'];
  assert.ok((oldest.influence?.median ?? 0) > 0);
  assert.deepEqual([oldest.researchLevels, oldest.stations], [1, 1], 'halfway from 0 to Alice');
  assert.deepEqual(bots.progress['0_1'], {
    accounts: 0,
    influence: null,
    researchLevels: null,
    stations: null,
  });
  assert.equal(bots.progress['31_up'].stations, 1);

  assert.deepEqual(players.combat, {
    attacker: { battles: 6, won: 4, shipsSent: 223, shipsLost: 211, stationsDestroyed: 1 },
    defender: { battles: 6, repelled: 1, shipsLost: 213, stationsLost: 1 },
    accounts: {
      attacked_someone: 3,
      attack_won: 2,
      attack_losses: 3,
      station_destroyed: 1,
      was_attacked: 4,
      attack_repelled: 1,
      defense_losses: 4,
      station_lost: 1,
    },
  });
  assert.deepEqual(bots.combat.attacker, {
    battles: 1,
    won: 1,
    shipsSent: 2,
    shipsLost: 1,
    stationsDestroyed: 0,
  });
  assert.deepEqual(bots.combat.defender, {
    battles: 1,
    repelled: 1,
    shipsLost: 0,
    stationsLost: 0,
  });

  assert.deepEqual(players.features, {
    transport: 1,
    combat: 2,
    alliance: 1,
    colony: 1,
    expedition: 1,
    warp: 1,
  });
  assert.equal(bots.features.combat, 0, 'left before the period');

  const nobody = (await computeBalancing(7, at('01-01'))).answer.players;
  assert.equal(nobody.accounts, 0);
  assert.equal(nobody.economy.resources.carbon.held, null);
});

test('storage research raises the capacity behind the fill', async () => {
  const before = (await computeBalancing(7, NOW)).answer.bots.economy.resources.carbon.fill;
  assert.equal(before?.median, 0);
  const { userId, stationId } = bases.robot;
  await setTestResources(stationId, { carbon: 1_000 });
  await grantResearch(userId, { hardened_storage: 3 });
  const plain = await getStationStorageCapacity(bases.bob.stationId);
  const raised = await getStationStorageCapacity(stationId);
  assert.ok(raised > plain);
  const after = (await computeBalancing(7, NOW)).answer.bots.economy.resources.carbon.fill;
  about(after?.median, 1_000 / raised);
});

const MARCH = at('03-31');

test('coming back is judged by the seven days after the latest attack', async () => {
  const raider = await addStation(await addUser('raider', at('01-01'), [], { role: 'bot' }));
  const victim = async (
    name: string,
    attackedOn: string[],
    activeOn: string[],
    overrides: Parameters<typeof createTestUser>[0] = {}
  ) => {
    const base = await addStation(await addUser(name, at('01-01'), activeOn, overrides));
    // The first moment of a day still belongs to it.
    for (const day of attackedOn) await fight(raider, base, at(day, '00:00:00'));
  };
  await victim('lastDay', ['03-17'], ['03-24']);
  await victim('tooLate', ['03-20'], ['03-20', '03-28']);
  await victim('twice', ['03-17', '03-22'], ['03-19']);
  await victim('notOver', ['03-24'], ['03-25']);
  await victim('left', ['03-18'], [], { status: 'inactive' });
  await victim('earlier', ['03-16'], ['03-17']);
  await victim('uncounted', ['03-09'], ['03-10']);

  const week = (await computeBalancing(7, MARCH)).answer;
  assert.deepEqual(week.afterAttack, { judged: 3, cameBack: 1, closed: 1 });
  const month = (await computeBalancing(30, MARCH)).answer;
  assert.deepEqual(month.afterAttack, { judged: 4, cameBack: 2, closed: 1 });

  const names = async (key: AdminPlayerTrait) => (await open(key, MARCH)).names;
  assert.deepEqual(await names('came_back'), ['lastDay']);
  assert.deepEqual(await names('not_back'), ['tooLate', 'twice']);
});

const open = async (key: AdminPlayerTrait, now: Date, text = '') => {
  const { total, players } = await searchPlayersAt(
    {
      text,
      sort: 'name',
      descending: false,
      filters: { trait: { key, days: 7 } },
      limit: 100,
      offset: 0,
    },
    now
  );
  return { total, names: players.map(({ name }) => name.replace(`-${tag}`, '')) };
};

/** The number the page shows for a trait. */
function countOf({ players, afterAttack }: AdminBalancing, trait: AdminPlayerTrait): number {
  const numbers = new Map<string, number>([
    ...Object.entries(players.economy.resources).map(([key, { full }]): [string, number] => [
      `storage_full_${key}`,
      full,
    ]),
    ...Object.entries(players.progress).map(([band, { accounts }]): [string, number] => [
      `signup_${band}`,
      accounts,
    ]),
    ...Object.entries(players.combat.accounts),
    ...Object.entries(players.features).map(([feature, users]): [string, number] => [
      `uses_${feature}`,
      users,
    ]),
    ['came_back', afterAttack.cameBack],
    ['not_back', afterAttack.judged - afterAttack.cameBack],
  ]);
  const number = numbers.get(trait);
  assert.ok(number !== undefined, trait);
  return number;
}

test('every row opens as many players as it says, and combines with a search', async () => {
  for (const now of [NOW, MARCH]) {
    const { answer } = await computeBalancing(7, now);
    for (const trait of AdminPlayerTraitSchema.options) {
      assert.equal((await open(trait, now)).total, countOf(answer, trait), trait);
    }
  }
  assert.deepEqual((await open('storage_full_titanium', NOW)).names, ['bob']);
  assert.deepEqual((await open('signup_2_3', NOW)).names, ['bob', 'day2', 'day3']);
  assert.deepEqual((await open('was_attacked', NOW)).names, ['alice', 'bob', 'boss', 'idle']);
  assert.deepEqual((await open('was_attacked', NOW, `ali`)).names, ['alice']);
  assert.deepEqual((await open('uses_expedition', NOW, 'alice')).total, 0);
});

test('a day of daily stats keeps the seven whole days before it, and older rows stay valid', async () => {
  // The server writes the row in the first hour of a day.
  await recordDailyStats(at('07-01', '00:00:30'));
  const [row] = await getDb().select().from(dailyStats).where(eq(dailyStats.day, '2003-07-01'));
  const { balancing, ...older } = row!.totals;
  assert.equal(balancing?.players.accounts, 14, 'the one last active on the first day included');
  assert.equal(balancing.bots.combat.attacker.battles, 1, 'fought in its first second');
  const { players, bots, afterAttack } = (await computeBalancing(7, at('06-30', '23:59:59.999')))
    .answer;
  assert.deepEqual(balancing, { players, bots, afterAttack });
  assert.deepEqual(DailyTotalsSchema.parse(row!.totals), row!.totals);
  assert.ok(DailyTotalsSchema.safeParse(older).success);
});

test('the route answers from the cache and for its three periods only', async () => {
  const boss = await addUser('operator', new Date(), [], { role: 'admin' });
  const get = (days: number) =>
    app.inject({ url: `/api/admin/balancing?days=${days}`, headers: authHeaders(app, boss) });
  const answer = await get(30);
  assert.equal(answer.statusCode, 200, answer.body);
  assert.equal(answer.json<AdminBalancing>().days, 30);
  assert.deepEqual((await get(30)).json(), answer.json());
  assert.equal((await get(8)).statusCode, 400);

  const list = await app.inject({
    method: 'POST',
    url: '/api/admin/players/search',
    headers: authHeaders(app, boss),
    payload: {
      text: '',
      sort: 'name',
      descending: false,
      filters: { trait: { key: 'uses_warp', days: 30 } },
      limit: 1,
      offset: 0,
    },
  });
  assert.equal(list.statusCode, 200);
  assert.equal(
    list.json<{ total: number }>().total,
    answer.json<AdminBalancing>().players.features.warp
  );
});
