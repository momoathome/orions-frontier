import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { eq, lt } from 'drizzle-orm';
import {
  DailyTotalsSchema,
  flightKinds,
  type AdminBotPage,
  type AdminFlight,
  type AdminFlightPage,
  type AdminSectorDetail,
  type AdminSectorPage,
  type AdminWorld,
  type MinedObjects,
} from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import {
  asteroidAssignments,
  asteroids,
  asteroidVeins,
} from '../../src/lib/db/schema/asteroids.js';
import { botControllers } from '../../src/lib/db/schema/bot-controllers.js';
import { combatMissions, stationGarrisons } from '../../src/lib/db/schema/combat-missions.js';
import { dailyStats } from '../../src/lib/db/schema/daily-stats.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { spawnSlots } from '../../src/lib/db/schema/spawn-slots.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { worldMissions } from '../../src/lib/db/schema/world-missions.js';
import { WORLD_CONFIG } from '../../src/lib/world-config.js';
import { recordDailyStats } from '../../src/services/admin/index.js';
import { computeOverview } from '../../src/services/admin/overview.js';
import { computeWorld } from '../../src/services/admin/world.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const { WIDTH } = WORLD_CONFIG.SECTOR;
const HOUR = 3_600_000;
const userIds: string[] = [];
const sectorIds: string[] = [];
const app = await buildTestApp();
let headers: Record<string, string>;
let adminId: string;

before(async () => {
  await runMigrations();
  await initDb();
  adminId = await addUser({ role: 'admin' });
  headers = authHeaders(app, adminId);
});
after(async () => {
  await getDb().delete(dailyStats).where(lt(dailyStats.day, '2000-01-01'));
  await deleteTestData({ userIds, sectorIds });
  await app.close();
  await closeDb();
});

async function addUser(overrides: Parameters<typeof createTestUser>[0] = {}) {
  const user = await createTestUser(overrides);
  userIds.push(user.id);
  return user.id;
}
const addSector = async (overrides: Parameters<typeof createTestSector>[0] = {}) => {
  const sector = await createTestSector(overrides);
  sectorIds.push(sector.id);
  return sector;
};
const read = async <T>(url: string): Promise<T> => {
  const response = await app.inject({ url: `/api/admin/world${url}`, headers });
  assert.equal(response.statusCode, 200, response.body);
  return response.json<T>();
};
const status = async (url: string) =>
  (await app.inject({ url: `/api/admin/world${url}`, headers })).statusCode;

const flight = async (
  stationId: string,
  purpose: typeof spacecraftTrips.$inferInsert.purpose,
  groupSize: number,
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
      groupSize,
      fromType: 'station',
      fromId: stationId,
      toType: 'station',
      toId: stationId,
      departedAt: new Date(Date.now() - HOUR),
      arrivesAt: new Date(Date.now() + HOUR),
      purpose,
      ...overrides,
    })
    .returning();
  return trip!;
};
const expedition = async (
  userId: string,
  originStationId: string,
  overrides: Partial<typeof worldMissions.$inferInsert> = {}
) => {
  const [mission] = await getDb()
    .insert(worldMissions)
    .values({
      userId,
      originStationId,
      spacecraftKey: 'voyager',
      missionType: 'expedition',
      targetSectorX: 1,
      targetSectorY: 1,
      departedAt: new Date(Date.now() - HOUR),
      arrivesAt: new Date(Date.now() + HOUR),
      ...overrides,
    })
    .returning();
  return mission!;
};

/** Every number by its path. */
const flat = (figures: object, path = ''): [string, number][] => {
  const entries: [string, unknown][] = Object.entries(figures);
  return entries.flatMap(([key, value]): [string, number][] => {
    if (typeof value === 'number') return [[path + key, value]];
    return typeof value === 'object' && value ? flat(value, `${path}${key}.`) : [];
  });
};
/** Every number that changed between two answers. */
function changes(from: object, to: object): Record<string, number> {
  const known = new Map(flat(from));
  return Object.fromEntries(
    flat(to)
      .map(([path, value]): [string, number] => [path, value - (known.get(path) ?? 0)])
      .filter(([, change]) => change !== 0)
  );
}
const partsOf = ({ playersOnly, botsOnly, both, neither }: Omit<MinedObjects, 'total'>) =>
  playersOnly + botsOnly + both + neither;

test('the figures split the world by owner, add up, and count the admin as a player', async () => {
  const now = new Date();
  const before = await computeWorld(now);
  const [player, bot] = [await addUser(), await addUser({ role: 'bot' })];
  const sector = await addSector({ createdAt: now });
  const station = (userId: string, overrides = {}) =>
    createTestStation({ userId, sectorId: sector.id, ...overrides });
  const [home, botHome, adminHome] = [
    await station(player),
    await station(bot),
    await station(adminId),
  ];
  await station(player, { destroyedAt: now });
  await getDb().insert(botControllers).values({ userId: bot, profile: 'warlord' });

  const rocks = await getDb()
    .insert(asteroids)
    .values(
      [
        { kind: 'asteroid' as const, size: 'small' as const },
        { kind: 'asteroid' as const, size: 'large' as const },
        { kind: 'ruin' as const, size: 'large' as const },
      ].map((rock, x) => ({ ...rock, x, y: 0, chunkX: 0, chunkY: 0, sectorId: sector.id }))
    )
    .returning();
  const [shared, idle, ruin] = rocks.map((rock) => rock.id);
  await getDb()
    .insert(asteroidVeins)
    .values(
      [shared, shared, idle, ruin].map((asteroidId, index) => ({
        asteroidId: asteroidId!,
        veinType: 'primary' as const,
        resourceKey: 'carbon' as const,
        remainingAmount: 100 * (index + 1),
        initialAmount: 1_000,
      }))
    );
  const assign = (asteroidId: string | undefined, stationId: string, assignedAmount: number) => ({
    asteroidId: asteroidId!,
    stationId,
    spacecraftKey: 'mole',
    assignedAmount,
  });
  await getDb()
    .insert(asteroidAssignments)
    .values([
      assign(shared, home.id, 5),
      assign(shared, botHome.id, 4),
      assign(ruin, home.id, 2),
      assign(idle, adminHome.id, 9),
    ]);

  const later = new Date(now.getTime() + HOUR);
  await flight(home.id, 'mine', 3);
  await flight(home.id, 'mining_return', 2, {
    departedAt: later,
    cargoManifest: { carbon: 70, titanium: 5 },
  });
  await flight(botHome.id, 'mining_return', 4, { cargoManifest: { carbon: 11 } });
  await flight(adminHome.id, 'mining_return', 9, { cargoManifest: { carbon: 1_000 } });
  await expedition(player, home.id, { settleFailures: 1 });
  const raid = await flight(home.id, 'combat', 6);
  await getDb()
    .insert(combatMissions)
    .values({
      userId: player,
      attackerStationId: home.id,
      defenderStationId: botHome.id,
      outboundTripId: raid.id,
      attackerFleet: { fighter: 6 },
      attackerAmount: 6,
    });
  await getDb()
    .insert(stationGarrisons)
    .values({
      ownerUserId: player,
      homeStationId: home.id,
      hostStationId: botHome.id,
      fleet: { fighter: 3, cruiser: 2 },
      status: 'stationed',
      createdAt: now,
    });
  await flight(adminHome.id, 'transport', 1, { settleFailures: 10 });

  const world = await computeWorld(now);
  assert.deepEqual(changes(before, world), {
    'flights.mining.out.flights.players': 1,
    'flights.mining.out.ships.players': 3,
    'flights.mining.back.flights.players': 1,
    'flights.mining.back.ships.players': 9,
    'flights.mining.back.flights.bots': 1,
    'flights.mining.back.ships.bots': 4,
    'flights.transport.out.flights.players': 1,
    'flights.transport.out.ships.players': 1,
    'flights.expedition.out.flights.players': 1,
    'flights.expedition.out.ships.players': 1,
    'flights.attack.out.flights.players': 1,
    'flights.attack.out.ships.players': 6,
    'asteroids.sizes.small.total': 1,
    'asteroids.sizes.small.both': 1,
    'asteroids.sizes.small.unitsLeft': 300,
    'asteroids.sizes.small.unitsAtStart': 2_000,
    'asteroids.sizes.large.total': 1,
    'asteroids.sizes.large.playersOnly': 1,
    'asteroids.sizes.large.unitsLeft': 300,
    'asteroids.sizes.large.unitsAtStart': 1_000,
    'asteroids.total.total': 2,
    'asteroids.total.both': 1,
    'asteroids.total.playersOnly': 1,
    'asteroids.total.unitsLeft': 600,
    'asteroids.total.unitsAtStart': 3_000,
    'salvage.ruin.total': 1,
    'salvage.ruin.playersOnly': 1,
    'salvage.ruin.unitsLeft': 400,
    'salvage.ruin.unitsAtStart': 1_000,
    'miners.onAsteroids.players': 14,
    'miners.onAsteroids.bots': 4,
    'miners.onSalvage.players': 2,
    'miners.phases.out.players': 3,
    'miners.phases.working.players': 2,
    'miners.phases.back.players': 9,
    'miners.phases.back.bots': 4,
    'miners.loads.carbon.players': 1_070,
    'miners.loads.carbon.bots': 11,
    'miners.loads.titanium.players': 5,
    'sectors.inhabitants.total': 1,
    'sectors.inhabitants.both': 1,
    'sectors.unlocked.12.sectors': 1,
    'sectors.byStations.3.sectors': 1,
    ...(before.sectors.byStations[3] ? {} : { 'sectors.byStations.3.stations': 3 }),
    ...(before.sectors.byStations[2] ? {} : { 'sectors.byStations.2.stations': 2 }),
    ...(before.sectors.byStations[1] ? {} : { 'sectors.byStations.1.stations': 1 }),
    'stations.active.players': 2,
    'stations.active.bots': 1,
    'stations.destroyed.players': 1,
    'stations.attacked.bots': 1,
    'stations.garrisons.fleets.players': 1,
    'stations.garrisons.ships.players': 5,
    'bots.total': 1,
    'bots.profiles.warlord': 1,
    'bots.goals.none': 1,
    'problems.failing': 2,
    'problems.needRepair': 1,
  });

  const { sizes, total } = world.asteroids;
  for (const objects of [total, ...Object.values(sizes), ...Object.values(world.salvage)]) {
    assert.equal(partsOf(objects), objects.total);
  }
  assert.equal(
    Object.values(sizes).reduce((sum, size) => sum + size.total, 0),
    total.total
  );
  assert.equal(
    world.sectors.byStations.reduce((sum, row) => sum + row.sectors, 0),
    world.sectors.inhabitants.total
  );
  assert.equal(world.sectors.unlocked.length, 13);
  const { universe } = await computeOverview(7, now);
  for (const kind of flightKinds) {
    const { out, back } = world.flights[kind];
    const { flights, ships } = universe.flights[kind];
    assert.equal(out.flights.players + back.flights.players, flights.players, kind);
    assert.equal(out.ships.bots + back.ships.bots, ships.bots, kind);
  }
  assert.equal(universe.asteroids.total, total.total);

  await recordDailyStats(new Date('1999-08-01T10:00:00Z'));
  const [row] = await getDb().select().from(dailyStats).where(eq(dailyStats.day, '1999-08-01'));
  const { miners, garrisons, ...older } = DailyTotalsSchema.parse(row?.totals);
  assert.deepEqual(miners, {
    players: world.miners.onAsteroids.players + world.miners.onSalvage.players,
    bots: world.miners.onAsteroids.bots + world.miners.onSalvage.bots,
  });
  assert.deepEqual(garrisons, world.stations.garrisons);
  assert.ok(DailyTotalsSchema.safeParse(older).success, 'a row from before is still valid');

  // The total of each list is the figure computed at the same time.
  for (const kind of flightKinds) {
    const { out, back } = world.flights[kind];
    for (const owner of ['players', 'bots'] as const) {
      const page = await read<AdminFlightPage>(`/flights?kind=${kind}&owner=${owner}`);
      assert.equal(page.total, out.flights[owner] + back.flights[owner], `${kind} ${owner}`);
      assert.ok(page.flights.every((entry) => entry.kind === kind));
    }
  }
  assert.equal(
    (await read<AdminFlightPage>('/flights?failing=true')).total,
    world.problems.failing
  );
});

test('the flight list pages over trips and missions without repeating or losing one', async () => {
  const [player, bot] = [await addUser(), await addUser({ role: 'bot' })];
  // Far away, so no other row of the shared database flies there.
  const sector = await addSector({ sectorX: 100_000, sectorY: -100_000 });
  const { sectorX, sectorY } = sector;
  const [x, y] = [sectorX * WIDTH, sectorY * WORLD_CONFIG.SECTOR.HEIGHT];
  const at = { sectorId: sector.id, x, y };
  const [home, botHome] = [
    await createTestStation({ userId: player, name: 'Origin', ...at }),
    await createTestStation({ userId: bot, name: 'Harbour', ...at }),
  ];
  const adminHome = await createTestStation({ userId: adminId, ...at });
  const same = new Date(Date.now() + HOUR);
  const outward = { fromX: x, fromY: y, toX: 5, toY: 5, arrivesAt: same };
  const gone = { fromType: 'asteroid' as const, fromId: randomUUID() };
  const starts = await flight(home.id, 'transport', 2, { ...outward, toId: botHome.id });
  const lands = await flight(botHome.id, 'mining_return', 3, {
    ...gone,
    fromX: 5,
    fromY: 5,
    toX: x + WIDTH / 2 - 0.5,
    toY: y,
    arrivesAt: same,
  });
  const nextDoor = await flight(home.id, 'support', 1, {
    fromX: 5,
    fromY: 5,
    toX: x + WIDTH / 2,
    toY: y,
  });
  const lowerBorder = await flight(home.id, 'support', 1, {
    toX: x - WIDTH / 2,
    toY: y,
    settleFailures: 2,
    retryAt: same,
  });
  await flight(home.id, 'mining_return', 1, { ...outward, departedAt: same });
  const adminTrip = await flight(adminHome.id, 'transport', 1, { ...outward, settleFailures: 1 });
  const missions = [
    await expedition(player, home.id, { arrivesAt: same }),
    await expedition(bot, botHome.id, { arrivesAt: same }),
    await expedition(player, home.id, { arrivesAt: new Date(same.getTime() + 1) }),
  ];

  const list = (query: string) => read<AdminFlightPage>(`/flights?sectorId=${sector.id}&${query}`);
  const all = await list('');
  const expected = [starts, lands, lowerBorder, adminTrip, ...missions].map(({ id }) => id).sort();
  assert.equal(all.total, 7);
  assert.deepEqual(all.sector, { sectorX, sectorY });
  assert.deepEqual(all.flights.map(({ id }) => id).sort(), expected);
  assert.ok(!all.flights.some(({ id }) => id === nextDoor.id), 'the border is the next sector');
  const paged: AdminFlight[] = [];
  for (let offset = 0; offset < 7; offset += 2) {
    paged.push(...(await list(`limit=2&offset=${offset}`)).flights);
  }
  assert.deepEqual(paged, all.flights);
  const times = all.flights.map(({ arrivesAt }) => arrivesAt);
  assert.deepEqual(times, [...times].sort());

  const byId = new Map(all.flights.map((entry) => [entry.id, entry]));
  assert.partialDeepStrictEqual(byId.get(starts.id), {
    kind: 'transport',
    leg: 'out',
    owner: { id: player, role: 'player' },
    origin: { name: 'Origin', x, y },
    target: { name: 'Harbour', x: 5, y: 5 },
    ships: 2,
    failures: 0,
    retryAt: null,
  });
  assert.partialDeepStrictEqual(byId.get(lands.id), {
    kind: 'mining',
    leg: 'back',
    owner: { id: bot, role: 'bot' },
    origin: { name: 'An asteroid now gone' },
  });
  assert.partialDeepStrictEqual(byId.get(missions[0]!.id), {
    kind: 'expedition',
    leg: 'out',
    ships: 1,
    origin: { name: 'Origin' },
    target: { name: 'Sector 1, 1', x: WIDTH, y: WORLD_CONFIG.SECTOR.HEIGHT },
  });
  assert.equal(byId.get(lowerBorder.id)?.retryAt, same.toISOString());

  assert.equal((await list('owner=bots')).total, 2);
  assert.equal((await list('owner=players')).total, 5, 'with the trip of the admin');
  assert.deepEqual(
    (await list('kind=expedition&owner=bots')).flights.map(({ id }) => id),
    [missions[1]!.id]
  );
  const failing = await list('failing=true');
  assert.deepEqual(
    failing.flights.map(({ id }) => id).sort(),
    [lowerBorder.id, adminTrip.id].sort()
  );
  assert.equal(failing.flights.find(({ id }) => id === adminTrip.id)?.owner.role, 'admin');

  assert.equal(await status(`/flights?sectorId=${randomUUID()}`), 404);
  assert.equal(await status('/flights?kind=picnic'), 400);
});

test('sectors are listed newest first and open their stations', async () => {
  const [player, bot] = [await addUser(), await addUser({ role: 'bot' })];
  const future = new Date('2200-01-01T00:00:00Z');
  const sector = await addSector({ createdAt: future });
  const { id } = sector;
  const twin = await addSector({ createdAt: future });
  const home = await createTestStation({ userId: player, sectorId: id, name: 'First' });
  const botHome = await createTestStation({ userId: bot, sectorId: id, name: 'Second' });
  await createTestStation({ userId: player, sectorId: id, destroyedAt: new Date() });
  const slot = (slotIndex: number, stationId?: string) => ({
    slotIndex,
    stationId,
    sectorId: id,
    x: 0,
    y: 0,
  });
  const slots = await getDb()
    .insert(spawnSlots)
    .values([slot(0, home.id), slot(1, botHome.id), slot(2), slot(3)])
    .returning();
  await expedition(player, home.id, {
    missionType: 'colonization',
    targetSlotId: slots[2]!.id,
  });
  const [mined] = await getDb()
    .insert(asteroids)
    .values(
      (['asteroid', 'asteroid', 'ruin'] as const).map((kind, x) => ({
        x,
        y: 0,
        chunkX: 0,
        chunkY: 0,
        size: 'small' as const,
        kind,
        sectorId: id,
      }))
    )
    .returning();
  await getDb()
    .insert(asteroidAssignments)
    .values({ asteroidId: mined!.id, stationId: botHome.id, spacecraftKey: 'mole' });

  const page = await read<AdminSectorPage>('/sectors?limit=2');
  assert.deepEqual(
    page.sectors.map((row) => row.id),
    [id, twin.id].sort()
  );
  const [first] = (await read<AdminSectorPage>('/sectors?limit=1&offset=1')).sectors;
  assert.deepEqual(first, page.sectors[1]);
  assert.equal(page.total, (await computeWorld(new Date())).sectors.inhabitants.total);
  const listed = page.sectors.find((row) => row.id === id);
  assert.deepEqual(listed, {
    id,
    sectorX: sector.sectorX,
    sectorY: sector.sectorY,
    position: {
      x: sector.sectorX * WIDTH,
      y: sector.sectorY * WORLD_CONFIG.SECTOR.HEIGHT,
    },
    unlockedAt: future.toISOString(),
    stations: { players: 1, bots: 1 },
    slots: { free: 1, total: 4 },
    asteroids: { mined: 1, total: 2 },
  });

  const { activeStations, ...head } = await read<AdminSectorDetail>(`/sectors/${id}`);
  assert.deepEqual(head, listed);
  assert.deepEqual(
    activeStations.map(({ name, owner }) => [name, owner.id, owner.role]),
    [
      ['First', player, 'player'],
      ['Second', bot, 'bot'],
    ]
  );
  assert.equal(await status(`/sectors/${randomUUID()}`), 404);
});

test('bots come most blocked first, with the goal of every station', async () => {
  const sector = await addSector();
  const day = (n: number) => new Date(Date.UTC(1999, 0, n));
  const addBot = async (controller: Partial<typeof botControllers.$inferInsert>, stations = 1) => {
    const userId = await addUser({ role: 'bot' });
    const own = [];
    for (let n = 1; n <= stations; n += 1) {
      own.push(await createTestStation({ userId, sectorId: sector.id, createdAt: day(n) }));
    }
    await getDb()
      .insert(botControllers)
      .values({ userId, profile: 'technocrat', ...controller });
    return { userId, own };
  };
  const player = await addUser({ username: `prey-${sector.id}` });
  const target = await createTestStation({ userId: player, sectorId: sector.id, name: 'Prey' });
  const raid = { activeGoalType: 'raid' as const, activeGoalTarget: `station:${target.id}` };

  const waiting = await addBot({ ...raid, lastProgressAt: day(5), blockedCount: 3 });
  const longest = await addBot({ ...raid, goalStartedAt: day(2), blockedCount: 3 });
  const second = await addBot({ profile: 'pioneer', lastProgressAt: day(9) }, 2);
  const [secondHome, colony] = second.own;
  await getDb()
    .update(botControllers)
    .set({
      activeGoalType: 'increase_capacity',
      activeGoalTarget: `station:${secondHome!.id}:warehouse`,
      lastAction: 'waiting',
      lastReason: 'Storage is full',
      updatedAt: day(10),
      stationGoals: {
        [colony!.id]: {
          goalType: 'explore_sector',
          targetRef: 'sector:2:-3',
          goalStartedAt: day(3).toISOString(),
          lastProgressAt: day(4).toISOString(),
          blockedCount: 4,
        },
      },
    })
    .where(eq(botControllers.userId, second.userId));
  const homeless = await addBot({ ...raid, blockedCount: 4 }, 0);
  const slotless = await addUser({ role: 'bot' });
  const closed = await addUser({ role: 'bot', status: 'inactive' });

  const all = await read<AdminBotPage>('/bots?limit=200');
  const mine = new Set([
    waiting.userId,
    longest.userId,
    second.userId,
    homeless.userId,
    slotless,
    closed,
  ]);
  const seen = all.bots.filter((bot) => mine.has(bot.id));
  assert.deepEqual(
    seen.map((bot) => bot.id),
    [second.userId, longest.userId, waiting.userId, ...[homeless.userId, slotless].sort()]
  );
  assert.equal(seen.find((bot) => bot.id === slotless)?.profile, null);
  assert.deepEqual(seen.find((bot) => bot.id === homeless.userId)?.stations, []);
  assert.deepEqual(seen[1]?.stations[0]?.goal, {
    type: 'raid',
    target: {
      name: 'Prey',
      position: { x: 0, y: 0 },
      owner: { id: player, name: `prey-${sector.id}`, role: 'player' },
      topic: null,
    },
    startedAt: day(2).toISOString(),
    lastProgressAt: null,
    blocked: 3,
  });
  assert.partialDeepStrictEqual(seen[0], {
    profile: 'pioneer',
    lastAction: { action: 'waiting', reason: 'Storage is full', at: day(10).toISOString() },
    stations: [
      {
        id: secondHome!.id,
        goal: {
          type: 'increase_capacity',
          target: { owner: null, topic: { kind: 'building', key: 'warehouse', level: null } },
          lastProgressAt: day(9).toISOString(),
          blocked: 0,
        },
      },
      {
        id: colony!.id,
        goal: {
          type: 'explore_sector',
          target: {
            name: 'Sector 2, -3',
            position: { x: 2 * WIDTH, y: -3 * WORLD_CONFIG.SECTOR.HEIGHT },
          },
          startedAt: day(3).toISOString(),
          lastProgressAt: day(4).toISOString(),
          blocked: 4,
        },
      },
    ],
  });

  const { bots: figures } = await computeWorld(new Date());
  assert.equal(all.total, figures.total);
  const filtered = async (query: string) => {
    const page = await read<AdminBotPage>(`/bots?limit=200&${query}`);
    return { total: page.total, ids: page.bots.map((bot) => bot.id).filter((id) => mine.has(id)) };
  };
  const pioneers = await filtered('profile=pioneer');
  assert.deepEqual(pioneers, { total: figures.profiles.pioneer, ids: [second.userId] });
  const raiders = await filtered('goal=raid');
  assert.deepEqual(raiders, {
    total: figures.goals.raid,
    ids: [longest.userId, waiting.userId],
  });
  const idle = await filtered('goal=none');
  assert.equal(idle.total, figures.goals.none);
  assert.ok(idle.ids.includes(homeless.userId), 'a goal without a home station is none');
  assert.deepEqual((await filtered('goal=explore_sector')).ids, [], 'only the home station counts');
  const page = await read<AdminBotPage>('/bots?limit=1&offset=1');
  assert.deepEqual(page.bots[0], all.bots[1]);
});

test('the figures are computed once for five minutes', async () => {
  const first = await read<AdminWorld>('');
  assert.equal((await read<AdminWorld>('')).computedAt, first.computedAt);
});
