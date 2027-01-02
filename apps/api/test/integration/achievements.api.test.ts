import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import { AchievementStateSchema, type AchievementState } from '@orions-frontier/shared';
import { buildApp } from '../../src/app.js';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { logbookEntries } from '../../src/lib/db/schema/logbook-entries.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { userAchievements, userCounters } from '../../src/lib/db/schema/user-achievements.js';
import { deleteAccount } from '../../src/services/account/index.js';
import { recordProgress, type CounterChange } from '../../src/services/achievements/index.js';
import { registerUser } from '../../src/services/auth/index.js';
import { startAttack } from '../../src/services/combat/index.js';
import { runWorldTick } from '../../src/services/simulation/index.js';
import { startTransport } from '../../src/services/transport/index.js';
import { settleTripArrival } from '../../src/services/transport/trip-arrivals.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  setTestResources,
  setTestBuildingLevel,
} from '../helpers/fixtures.js';

const PASSWORD = 'correct-password';
const app = await buildApp({
  jwtSecret: 'integration-test-secret',
  logger: false,
  strictResponses: true,
});
const userIds: string[] = [];
const sectorIds: string[] = [];
let address = 0;

before(async () => {
  await runMigrations();
  await initDb();
});
after(async () => {
  for (const userId of userIds) {
    await getDb().delete(userCounters).where(eq(userCounters.userId, userId));
    await getDb().delete(userAchievements).where(eq(userAchievements.userId, userId));
  }
  await deleteTestData({ userIds, sectorIds });
  await app.close();
  await closeDb();
});

async function call(method: 'GET' | 'POST', path: string, token?: string, payload?: object) {
  return app.inject({
    method,
    url: `/api${path}`,
    remoteAddress: `10.3.0.${(++address % 250) + 1}`,
    ...(payload ? { payload } : {}),
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}
async function player() {
  const email = `medal-${randomUUID()}@example.test`;
  const { id } = await registerUser(`medal-${randomUUID()}`, email, PASSWORD);
  userIds.push(id);
  const login = await call('POST', '/auth/login', undefined, { email, password: PASSWORD });
  return { id, token: login.json<{ token: string }>().token };
}
const load = async (token: string): Promise<AchievementState> =>
  AchievementStateSchema.parse((await call('GET', '/me/achievements', token)).json());
const names = (state: AchievementState) => state.unlocked.map(({ key, tier }) => `${key} ${tier}`);

async function counter(userId: string, key: 'shipped' | 'warp_flights' | 'attacks_won') {
  const [row] = await getDb()
    .select()
    .from(userCounters)
    .where(and(eq(userCounters.userId, userId), eq(userCounters.key, key)));
  return row?.value ?? 0;
}

/** Two stations of one player and a flight with 1,200 Carbon between them. */
async function shipment(userId: string) {
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const home = await createTestStation({ userId, sectorId: sector.id, name: 'Home' });
  const colony = await createTestStation({ userId, sectorId: sector.id, name: 'Colony', x: 300 });
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId: home.id, spacecraftKey: 'hauler', amount: 20 });
  await setTestBuildingLevel(home.id, 'dock', 10);
  await setTestResources(home.id, { carbon: 3_000 });
  await setTestResources(colony.id, 0);
  const send = async () => {
    await startTransport({
      userId,
      stationId: home.id,
      targetStationId: colony.id,
      cargo: { carbon: 1_200 },
      spacecraftKey: 'hauler',
      amount: 10,
    });
    const [trip] = await getDb()
      .select()
      .from(spacecraftTrips)
      .where(and(eq(spacecraftTrips.fromId, home.id), eq(spacecraftTrips.status, 'traveling')));
    assert.ok(trip);
    return trip;
  };
  return { home, colony, send };
}

test('a flight settled by two processes counts once and unlocks once', async () => {
  const { id, token } = await player();
  const { send } = await shipment(id);
  const trip = await send();
  const results = await Promise.all([settleTripArrival(trip), settleTripArrival(trip)]);
  assert.deepEqual(results.map(({ settled }) => settled).sort(), [false, true]);
  assert.equal(
    results.flatMap(({ events }) => events).filter((e) => e.type === 'achievement_unlocked').length,
    1
  );
  const state = await load(token);
  assert.equal(state.counters.shipped, 1_200);
  assert.deepEqual(
    state.unlocked.map(({ key, tier, seen }) => [key, tier, seen]),
    [['supply_lines', 1, false]]
  );
});

test('a settlement that fails counts nothing', async () => {
  const { id } = await player();
  await assert.rejects(
    getDb().transaction(async (tx) => {
      await recordProgress(tx, new Date(), [], [{ userId: id, key: 'shipped', amount: 5_000 }]);
      throw new Error('settlement failed');
    }),
    /settlement failed/
  );
  assert.equal(await counter(id, 'shipped'), 0);
  const rows = await getDb().select().from(userAchievements).where(eq(userAchievements.userId, id));
  assert.equal(rows.length, 0);
});

test('parallel settlements of one account all count', async () => {
  const { id } = await player();
  await Promise.all(
    Array.from({ length: 8 }, () =>
      getDb().transaction((tx) =>
        recordProgress(
          tx,
          new Date(),
          [],
          [
            { userId: id, key: 'warp_flights', amount: 1 },
            { userId: id, key: 'shipped', amount: 200 },
          ]
        )
      )
    )
  );
  assert.equal(await counter(id, 'shipped'), 1_600);
  assert.equal(await counter(id, 'warp_flights'), 8);
});

test('highest values never fall and Full Spectrum waits for the fifth resource', async () => {
  const { id, token } = await player();
  const record = (changes: Omit<CounterChange, 'userId'>[]) =>
    getDb().transaction((tx) =>
      recordProgress(
        tx,
        new Date(),
        [],
        changes.map((change) => ({ ...change, userId: id }))
      )
    );
  await record([{ key: 'max_core', amount: 6 }]);
  await record([{ key: 'max_core', amount: 3 }]);
  await record([
    { key: 'mined_carbon', amount: 1 },
    { key: 'mined_titanium', amount: 1 },
    { key: 'mined_hydrogenium', amount: 1 },
    { key: 'mined_kyber_crystal', amount: 1 },
  ]);
  assert.deepEqual(names(await load(token)), ['reactor_heart 1', 'reactor_heart 2']);
  await record([{ key: 'mined_astatine', amount: 1 }]);
  const state = await load(token);
  assert.equal(state.counters.max_core, 6);
  assert.ok(names(state).includes('full_spectrum 1'));
});

test('a world tick counts a finished building and notes the unlock in the logbook', async () => {
  const { id, token } = await player();
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const station = await createTestStation({ userId: id, sectorId: sector.id });
  await getDb()
    .update(stationBuildings)
    .set({ level: 5, upgradeEndsAt: new Date(Date.now() - 1_000), upgradePaidCost: [] })
    .where(
      and(eq(stationBuildings.stationId, station.id), eq(stationBuildings.buildingKey, 'core'))
    );
  await runWorldTick(new Date(), 0);
  const state = await load(token);
  assert.equal(state.counters.building_levels, 1);
  assert.equal(state.counters.max_core, 6);
  assert.deepEqual(names(state), ['reactor_heart 1', 'reactor_heart 2']);
  const entries = await getDb().select().from(logbookEntries).where(eq(logbookEntries.userId, id));
  assert.ok(entries.some((entry) => entry.summary === 'Achievement: Reactor Heart II'));
});

test('a won attack counts for the attacker, and hitting back within a day is Payback', async () => {
  const createdAt = new Date(Date.now() - 30 * 24 * 60 * 60 * 1_000);
  const [first, second] = [
    await createTestUser({ createdAt }),
    await createTestUser({ createdAt }),
  ];
  userIds.push(first.id, second.id);
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const base = async (userId: string, x: number) => {
    const station = await createTestStation({ userId, sectorId: sector.id, x });
    await getDb()
      .insert(stationSpacecrafts)
      .values({ stationId: station.id, spacecraftKey: 'merlin', amount: 2 })
      .onConflictDoUpdate({
        target: [stationSpacecrafts.stationId, stationSpacecrafts.spacecraftKey],
        set: { amount: 2 },
      });
    await setTestResources(station.id, { hydrogenium: 1_000 });
    return station;
  };
  const [one, two] = [await base(first.id, 0), await base(second.id, 300)];
  const strike = async (userId: string, from: string, to: string) => {
    await getDb()
      .update(stationSpacecrafts)
      .set({ amount: 0, lockedAmount: 0 })
      .where(eq(stationSpacecrafts.stationId, to));
    await startAttack({ userId, stationId: from, targetStationId: to, fleet: { merlin: 1 } });
    const [trip] = await getDb()
      .select()
      .from(spacecraftTrips)
      .where(and(eq(spacecraftTrips.fromId, from), eq(spacecraftTrips.purpose, 'combat')));
    assert.ok(trip);
    const { events } = await settleTripArrival(trip);
    return events.flatMap((e) =>
      e.type === 'achievement_unlocked' ? [`${e.userId === userId} ${e.achievementKey}`] : []
    );
  };
  const opening = await strike(first.id, one.id, two.id);
  assert.ok(opening.includes('true first_strike'));
  assert.ok(opening.includes('true lone_wolf'));
  assert.ok(!opening.includes('true payback'));
  await getDb()
    .update(stationSpacecrafts)
    .set({ amount: 2 })
    .where(
      and(eq(stationSpacecrafts.stationId, two.id), eq(stationSpacecrafts.spacecraftKey, 'merlin'))
    );
  assert.ok((await strike(second.id, two.id, one.id)).includes('true payback'));
  assert.equal(await counter(second.id, 'attacks_won'), 1);
});

test('progress is private, seen unlocks stay seen, and deleting the account clears both', async () => {
  const owner = await player();
  const stranger = await player();
  await getDb().transaction((tx) =>
    recordProgress(tx, new Date(), [], [{ userId: owner.id, key: 'colonies', amount: 2 }])
  );
  assert.equal((await call('GET', '/me/achievements')).statusCode, 401);
  assert.deepEqual(await load(stranger.token), { counters: {}, unlocked: [] });

  const unlocks = [{ key: 'new_horizons', tier: 1 }];
  // Another account cannot mark it.
  await call('POST', '/me/achievements/seen', stranger.token, { unlocks });
  assert.ok((await load(owner.token)).unlocked.every(({ seen }) => !seen));
  for (let i = 0; i < 2; i += 1) {
    const response = await call('POST', '/me/achievements/seen', owner.token, { unlocks });
    assert.equal(response.statusCode, 204);
  }
  assert.deepEqual(
    (await load(owner.token)).unlocked.map(({ tier, seen }) => [tier, seen]),
    [
      [1, true],
      [2, false],
    ]
  );
  const invalid = await call('POST', '/me/achievements/seen', owner.token, {
    unlocks: [{ key: 'nonsense', tier: 1 }],
  });
  assert.equal(invalid.statusCode, 400);

  await deleteAccount(owner.id, PASSWORD);
  const left = await getDb().select().from(userCounters).where(eq(userCounters.userId, owner.id));
  const unlocked = await getDb()
    .select()
    .from(userAchievements)
    .where(eq(userAchievements.userId, owner.id));
  assert.equal(left.length + unlocked.length, 0);
});
