import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import {
  ContractBoardSchema,
  onboardingMissionKeys,
  required,
  type ContractBoard,
  type ContractReward,
  type ContractTarget,
  type ResourceMap,
} from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { logbookEntries } from '../../src/lib/db/schema/logbook-entries.js';
import { spacecraftBuildOrders } from '../../src/lib/db/schema/spacecraft-build-orders.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { stationResources } from '../../src/lib/db/schema/station-resources.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import { userContracts } from '../../src/lib/db/schema/user-contracts.js';
import { userOnboarding } from '../../src/lib/db/schema/user-onboarding.js';
import { createRealtimeExecutionContext } from '../../src/lib/game-execution-context.js';
import { deleteContractsOfUser, recordProgress } from '../../src/services/achievements/index.js';
import {
  acceptContract,
  contractDay,
  getContractBoard,
  returnContract,
} from '../../src/services/contracts/index.js';
import { completeDueBuildings, completeDueSpacecraft } from '../../src/services/station/index.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  setTestResources,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const HOUR = 3_600_000;
const app = await buildTestApp();
const context = createRealtimeExecutionContext();
const { now } = context;
const later = (hours: number) => new Date(now.getTime() + hours * HOUR);
const userIds: string[] = [];
const sectorIds: string[] = [];

async function addPlayer(createdAt = later(-100)) {
  const user = await createTestUser({ createdAt });
  userIds.push(user.id);
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const station = await createTestStation({ userId: user.id, sectorId: sector.id, name: 'Home' });
  await setTestResources(station.id, 0);
  return { userId: user.id, stationId: station.id, sectorId: sector.id };
}

const REWARD: ContractReward = {
  kind: 'supplies',
  resources: { titanium: 300 },
  spacecraft: null,
  goal: null,
};
const mining = (resourceKey: 'carbon' | 'titanium' | 'hydrogenium', amount = 1_000) =>
  ({
    kind: 'mining',
    resourceKey,
    amount,
    atCurrentPace: 0,
    share: 0,
    targetShare: 0.25,
  }) satisfies ContractTarget;

/** The offers of today, as the Relay would have drawn them. */
async function offer(userId: string, targets: ContractTarget[], reward = REWARD) {
  const rows = await getDb()
    .insert(userContracts)
    .values(
      targets.map((target, position) => ({
        userId,
        contractDay: contractDay(now),
        position,
        target,
        reward,
        effort: 1,
        value: 300,
        hours: 24,
        needed:
          target.kind === 'mining' || target.kind === 'shipyard'
            ? target.amount
            : target.kind === 'research'
              ? target.toLevel - target.fromLevel
              : target.upgrades.reduce((sum, u) => sum + target.toLevel - u.fromLevel, 0),
      }))
    )
    .returning({ id: userContracts.id });
  return rows.map(({ id }) => id);
}

const delivery = (userId: string, stationId: string, credited: ResourceMap, at: Date) =>
  getDb().transaction((tx) =>
    recordProgress(tx, at, [
      {
        type: 'mining_delivery_completed',
        eventId: 'test',
        occurredAt: at,
        userId,
        stationId,
        tripId: 'trip',
        asteroidId: null,
        requested: credited,
        credited,
        discarded: {},
        targetVisibilityVerified: true,
        asteroidExhausted: false,
        assignmentEnded: false,
        wreckName: null,
      },
    ])
  );
const contractOf = (board: ContractBoard, id: string) =>
  required(
    board.contracts.find((contract) => contract.id === id),
    'contract'
  );
const post = (userId: string, path: string, payload?: object) =>
  app.inject({
    method: 'POST',
    url: `/api/me/contracts/${path}`,
    headers: authHeaders(app, userId),
    ...(payload ? { payload } : {}),
  });
const stock = async (stationId: string, key: 'titanium') => {
  const [row] = await getDb()
    .select()
    .from(stationResources)
    .where(and(eq(stationResources.stationId, stationId), eq(stationResources.resourceKey, key)));
  return row?.amount ?? 0;
};
const reasonOf = (response: { json: () => { error: { details: { reason: string } } } }) =>
  response.json().error.details.reason;

before(async () => {
  await runMigrations();
  await initDb();
});
after(async () => {
  await getDb().transaction(async (tx) => {
    for (const userId of userIds) await deleteContractsOfUser(tx, userId);
  });
  await deleteTestData({ userIds, sectorIds });
  await app.close();
  await closeDb();
});

test('the offers are drawn once a day, also for requests at the same moment', async () => {
  const { userId, stationId } = await addPlayer();
  await setTestResources(stationId, 20_000);
  await getDb()
    .update(stationBuildings)
    .set({ level: 7 })
    .where(
      and(eq(stationBuildings.stationId, stationId), eq(stationBuildings.buildingKey, 'warehouse'))
    );
  const boards = await Promise.all([1, 2, 3].map(() => getContractBoard(userId, context)));
  const ids = boards.map(({ contracts }) => contracts.map(({ id }) => id));
  assert.ok(required(ids[0], 'board').length > 0);
  assert.deepEqual(ids[1], ids[0]);
  assert.deepEqual(ids[2], ids[0]);

  const response = await app.inject({
    url: '/api/me/contracts',
    headers: authHeaders(app, userId),
  });
  assert.equal(response.statusCode, 200);
  assert.equal(ContractBoardSchema.parse(response.json()).limit, 3);
});

test('the Relay opens after a day, or with chapter 1 of the beginner missions', async () => {
  const { userId } = await addPlayer(later(-2));
  const closed = await getContractBoard(userId, context);
  assert.equal(closed.unlocked, false);
  assert.equal(closed.opensAt, later(22).toISOString());
  assert.deepEqual(closed.contracts, []);
  await getDb()
    .insert(userOnboarding)
    .values(onboardingMissionKeys.map((missionKey) => ({ userId, missionKey, claimedAt: now })));
  assert.equal((await getContractBoard(userId, context)).unlocked, true);
});

test('accepting at the same moment never takes more than three', async () => {
  const { userId } = await addPlayer();
  const ids = await offer(userId, [
    mining('carbon'),
    mining('titanium'),
    mining('hydrogenium'),
    { kind: 'research', key: 'weapons', fromLevel: 0, toLevel: 1 },
    { kind: 'shipyard', stationId: 'any', spacecraftKey: 'mole', amount: 2 },
  ]);
  const results = await Promise.allSettled(ids.map((id) => acceptContract(userId, id, context)));
  assert.equal(results.filter(({ status }) => status === 'fulfilled').length, 3);
  const board = await getContractBoard(userId, context);
  assert.equal(board.accepted, 3);
  assert.deepEqual(
    board.contracts.filter(({ state }) => state === 'offered').map(({ blocker }) => blocker),
    ['daily_limit', 'daily_limit']
  );
});

test('only work between accepting and the deadline counts, also when settled late', async () => {
  const { userId, stationId } = await addPlayer();
  const [id] = await offer(userId, [mining('carbon')]);
  const contract = required(id, 'contract');
  await delivery(userId, stationId, { carbon: 1_000 }, now);
  await acceptContract(userId, contract, context);
  await delivery(userId, stationId, { carbon: 1_000 }, later(-0.1));
  await delivery(userId, stationId, { carbon: 400, titanium: 900 }, later(1));
  // Settled long after the deadline, but due before it.
  await delivery(userId, stationId, { carbon: 300 }, later(24));
  await delivery(userId, stationId, { carbon: 5_000 }, later(24.01));
  const ended = await getContractBoard(userId, context.at(later(25)));
  assert.equal(contractOf(ended, contract).state, 'expired');
  assert.deepEqual(contractOf(ended, contract).progress, { current: 700, target: 1_000 });
  await delivery(userId, stationId, { carbon: 9_999 }, later(23));
  const fulfilled = contractOf(await getContractBoard(userId, context.at(later(25))), contract);
  assert.equal(fulfilled.state, 'fulfilled');
  assert.equal(fulfilled.progress.current, 1_000);
});

test('a reward is paid once and in full', async () => {
  const { userId, stationId } = await addPlayer();
  const [id] = await offer(userId, [mining('carbon')]);
  const contract = required(id, 'contract');
  const collect = () => post(userId, `${contract}/collect`, { stationId });
  assert.equal((await post(userId, `${contract}/accept`)).statusCode, 200);
  assert.equal(reasonOf(await collect()), 'not_fulfilled');
  await delivery(userId, stationId, { carbon: 1_000 }, later(0.1));

  await setTestResources(stationId, 1_000_000);
  assert.equal(reasonOf(await collect()), 'storage_full');
  assert.equal(await stock(stationId, 'titanium'), 1_000_000);
  await setTestResources(stationId, 0);

  const answers = await Promise.all([collect(), collect(), collect()]);
  assert.deepEqual(answers.map(({ statusCode }) => statusCode).sort(), [200, 400, 400]);
  assert.equal(await stock(stationId, 'titanium'), 300);
  const entries = await getDb()
    .select()
    .from(logbookEntries)
    .where(and(eq(logbookEntries.userId, userId), eq(logbookEntries.type, 'contract_collected')));
  assert.deepEqual(
    entries.map(({ summary }) => summary),
    ['The Orion Relay paid 300 Titanium']
  );
});

test('a full hangar takes back the resources of the same reward', async () => {
  const { userId, stationId } = await addPlayer();
  const [id] = await offer(userId, [mining('carbon')], {
    ...REWARD,
    spacecraft: { key: 'mole', amount: 500 },
  });
  const contract = required(id, 'contract');
  await acceptContract(userId, contract, context);
  await delivery(userId, stationId, { carbon: 1_000 }, later(0.1));
  const response = await post(userId, `${contract}/collect`, { stationId });
  assert.equal(reasonOf(response), 'hangar_full');
  assert.equal(await stock(stationId, 'titanium'), 0);
});

test('nobody reads, accepts or collects the contracts of another player', async () => {
  const owner = await addPlayer();
  const other = await addPlayer();
  const [id] = await offer(owner.userId, [mining('carbon')]);
  const contract = required(id, 'contract');
  assert.equal((await post(other.userId, `${contract}/accept`)).statusCode, 404);
  await acceptContract(owner.userId, contract, context);
  await delivery(other.userId, other.stationId, { carbon: 1_000 }, later(0.1));
  assert.equal(
    contractOf(await getContractBoard(owner.userId, context), contract).progress.current,
    0
  );
  await delivery(owner.userId, owner.stationId, { carbon: 1_000 }, later(0.1));
  const steal = await post(other.userId, `${contract}/collect`, { stationId: other.stationId });
  assert.equal(steal.statusCode, 404);
  // Nor does the owner send the reward to a station of somebody else.
  const gift = await post(owner.userId, `${contract}/collect`, { stationId: other.stationId });
  assert.equal(gift.statusCode, 404);
});

test('an upgrade contract counts levels already there and the ones finished after', async () => {
  const { userId, stationId } = await addPlayer();
  const scanner = and(
    eq(stationBuildings.stationId, stationId),
    eq(stationBuildings.buildingKey, 'scanner')
  );
  const [id] = await offer(userId, [
    { kind: 'building', stationId, toLevel: 4, upgrades: [{ key: 'scanner', fromLevel: 1 }] },
  ]);
  const contract = required(id, 'contract');
  await getDb().update(stationBuildings).set({ level: 2 }).where(scanner);
  await acceptContract(userId, contract, context);
  const upgrade = async (hours: number) => {
    await getDb()
      .update(stationBuildings)
      .set({ upgradeEndsAt: later(hours), upgradePaidCost: [] })
      .where(scanner);
    await completeDueBuildings(later(hours));
    return contractOf(await getContractBoard(userId, context), contract);
  };
  assert.equal((await upgrade(1)).progress.current, 2);
  const done = await upgrade(2);
  assert.equal(done.state, 'fulfilled');
  assert.deepEqual(done.progress, { current: 3, target: 3 });
});

test('ships count one by one while the order still runs', async () => {
  const { userId, stationId } = await addPlayer();
  const [id] = await offer(userId, [
    { kind: 'shipyard', stationId, spacecraftKey: 'mole', amount: 3 },
  ]);
  const contract = required(id, 'contract');
  await acceptContract(userId, contract, context);
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId, spacecraftKey: 'mole', amount: 0 })
    .onConflictDoNothing();
  await getDb()
    .insert(spacecraftBuildOrders)
    .values({
      stationId,
      spacecraftKey: 'mole',
      amount: 5,
      orderedAmount: 5,
      nextAt: later(1),
      endsAt: later(5),
      stepMs: HOUR,
      unitCost: [],
    });
  await completeDueSpacecraft(later(2), () => Promise.resolve([]));
  const board = await getContractBoard(userId, context);
  assert.deepEqual(contractOf(board, contract).progress, { current: 2, target: 3 });
});

test('a returned contract keeps its place, a lost station gives it back', async () => {
  const { userId, stationId, sectorId } = await addPlayer();
  const colony = await createTestStation({ userId, sectorId, name: 'Colony', x: 400 });
  const [carbon, core] = await offer(userId, [
    mining('carbon'),
    {
      kind: 'building',
      stationId: colony.id,
      toLevel: 9,
      upgrades: [{ key: 'core', fromLevel: 1 }],
    },
  ]);
  const [first, second] = [required(carbon, 'carbon'), required(core, 'core')];
  await acceptContract(userId, first, context);
  assert.equal((await acceptContract(userId, second, context)).accepted, 2);
  const returned = await returnContract(userId, first, context);
  assert.equal(returned.accepted, 2);
  assert.equal(contractOf(returned, first).state, 'returned');
  await delivery(userId, stationId, { carbon: 1_000 }, later(0.1));
  await assert.rejects(returnContract(userId, first, context));

  await getDb().update(stations).set({ destroyedAt: now }).where(eq(stations.id, colony.id));
  const board = await getContractBoard(userId, context);
  assert.equal(board.accepted, 1);
  assert.equal(contractOf(board, second).state, 'lost');
  assert.equal(contractOf(board, first).progress.current, 0);
});
