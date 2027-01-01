import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { and, eq, inArray } from 'drizzle-orm';
import { required, type AdminContracts, type ResourceMap } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { queuedJobs } from '../../src/lib/db/schema/queued-jobs.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { createRealtimeExecutionContext } from '../../src/lib/game-execution-context.js';
import { computeContracts } from '../../src/services/admin/contracts.js';
import { contractDay, loadContractPlayer } from '../../src/services/contracts/index.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  setTestResources,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const app = await buildTestApp();
const context = createRealtimeExecutionContext();
const hoursAgo = (hours: number) => new Date(context.now.getTime() - hours * 3_600_000);
const userIds: string[] = [];
const sectorIds: string[] = [];

const addPlayer = async (overrides: Parameters<typeof createTestUser>[0]) => {
  const user = await createTestUser(overrides);
  userIds.push(user.id);
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const station = await createTestStation({
    userId: user.id,
    sectorId: sector.id,
    name: 'Relay Home',
    createdAt: hoursAgo(200),
  });
  return { userId: user.id, stationId: station.id };
};

const deliver = async (
  stationId: string,
  spacecraftKey: string,
  arrivesAt: Date,
  cargoManifest: ResourceMap,
  cargoLost: ResourceMap | null = null
) => {
  const ofKey = and(
    eq(stationSpacecrafts.stationId, stationId),
    eq(stationSpacecrafts.spacecraftKey, spacecraftKey)
  );
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId, spacecraftKey, amount: 1 })
    .onConflictDoNothing();
  const [ships] = await getDb().select().from(stationSpacecrafts).where(ofKey);
  await getDb()
    .insert(spacecraftTrips)
    .values({
      stationSpacecraftId: required(ships, spacecraftKey).id,
      groupSize: 1,
      fromType: 'station',
      fromId: stationId,
      toType: 'station',
      toId: stationId,
      departedAt: new Date(arrivesAt.getTime() - 3_600_000),
      arrivesAt,
      purpose: 'mining_return',
      status: 'arrived',
      cargoManifest,
      cargoLost,
    });
};

let admin: Record<string, string>;
let active: Awaited<ReturnType<typeof addPlayer>>;
let gone: Awaited<ReturnType<typeof addPlayer>>;

before(async () => {
  await runMigrations();
  await initDb();
  const adminUser = await createTestUser({ role: 'admin' });
  userIds.push(adminUser.id);
  admin = authHeaders(app, adminUser.id);
  active = await addPlayer({ username: `relay-${randomUUID()}`, lastSeenAt: context.now });
  gone = await addPlayer({ lastSeenAt: hoursAgo(8 * 24) });
  const { stationId, userId } = active;
  await deliver(stationId, 'mole', hoursAgo(10), { titanium: 108_000 }, { carbon: 36_000 });
  await deliver(stationId, 'mole', hoursAgo(80), { titanium: 999_999 });
  await deliver(stationId, 'collector', hoursAgo(10), { hydrogenium: 999_999 });
  // Without asteroids in reach there is only what the stock can pay: the scanner far behind.
  await setTestResources(stationId, 20_000);
  await getDb()
    .update(stationBuildings)
    .set({ level: 7 })
    .where(
      and(
        eq(stationBuildings.stationId, stationId),
        inArray(stationBuildings.buildingKey, ['shipyard', 'warehouse', 'hangar', 'laboratory'])
      )
    );
  await getDb()
    .update(stationBuildings)
    .set({ upgradeEndsAt: hoursAgo(-1), upgradePaidCost: [] })
    .where(
      and(eq(stationBuildings.stationId, stationId), eq(stationBuildings.buildingKey, 'core'))
    );
  await getDb()
    .insert(queuedJobs)
    .values({ userId, stationId, kind: 'building', key: 'scanner', targetLevel: 4, paidCost: [] });
});
after(async () => {
  await deleteTestData({ userIds, sectorIds });
  await app.close();
  await closeDb();
});

test('the Relay measures 72 hours of mining with what was lost, without salvage', async () => {
  const loaded = required(await loadContractPlayer(active.userId, context), 'player');
  assert.deepEqual(loaded.player.minedPerHour, { titanium: 1_500, carbon: 500 });
});

test('a player who mines more than before is measured by the last six hours', async () => {
  const { userId, stationId } = await addPlayer({});
  await deliver(stationId, 'mole', hoursAgo(40), { titanium: 72_000 });
  await deliver(stationId, 'mole', hoursAgo(5), { carbon: 60_000 });
  const loaded = required(await loadContractPlayer(userId, context), 'player');
  assert.deepEqual(loaded.player.minedPerHour, { carbon: 10_000 });
});

test('ordered upgrades count as done, so no contract pays for them', async () => {
  const [levels, loaded] = await Promise.all([
    getDb().select().from(stationBuildings).where(eq(stationBuildings.stationId, active.stationId)),
    loadContractPlayer(active.userId, context),
  ]);
  const core = required(
    levels.find((row) => row.buildingKey === 'core'),
    'core'
  );
  const buildings = required(loaded?.player.stations[0], 'home').buildings;
  assert.equal(buildings.core, core.level + 1);
  assert.equal(buildings.scanner, 4);
});

test('the trial run lists recent players with three days of offers and always the same ones', async () => {
  const result = await computeContracts(context);
  assert.equal(result.days.length, 3);
  assert.equal(result.days[0], contractDay(context.now));
  const player = required(
    result.players.find(({ id }) => id === active.userId),
    'active player'
  );
  assert.equal(player.income, 2_000);
  assert.equal(player.incomeIsFloor, false);
  assert.equal(player.offers.length, 3);
  assert.ok(player.offers.every((offers) => offers.length > 0));
  const upgrades = player.offers
    .flat()
    .flatMap(({ target, station }) => (target.kind === 'building' ? [station] : []));
  assert.deepEqual([...new Set(upgrades)], ['Relay Home']);
  assert.ok(!result.players.some(({ id }) => id === gone.userId));
  assert.deepEqual(await computeContracts(context), result);
});

test('the panel gets the trial run', async () => {
  const response = await app.inject({ url: '/api/admin/contracts', headers: admin });
  assert.equal(response.statusCode, 200);
  const { players } = response.json<AdminContracts>();
  assert.ok(players.some(({ id }) => id === active.userId));
});

test('a contract day begins at four in the morning', () => {
  assert.equal(contractDay(new Date('2026-12-31T03:59:00Z')), '2026-12-30');
  assert.equal(contractDay(new Date('2026-12-31T04:00:00Z')), '2026-12-31');
});
