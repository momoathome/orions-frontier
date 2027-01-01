import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { after, before, test } from 'node:test';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import {
  buildings,
  requireSpacecraft,
  SETTLER_KEY,
  VOYAGER_DRONE,
} from '@orions-frontier/game-config';
import type { ResourceMap } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { sectors } from '../../src/lib/db/schema/sectors.js';
import { spawnSlots } from '../../src/lib/db/schema/spawn-slots.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { stationResources } from '../../src/lib/db/schema/station-resources.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import { users } from '../../src/lib/db/schema/users.js';
import { worldMissions } from '../../src/lib/db/schema/world-missions.js';
import { createRealtimeExecutionContext } from '../../src/lib/game-execution-context.js';
import { calcDistance, calcTravelHours } from '../../src/lib/travel.js';
import { destroyStation } from '../../src/services/combat/destruction.js';
import { ensureSector } from '../../src/services/map/sector.js';
import { createStation } from '../../src/services/station/station.js';
import { lockUserWorldMissions } from '../../src/services/missions/repositories/world-missions.js';
import {
  completeDueWorldMissions,
  startColonization,
  startExpedition,
} from '../../src/services/missions/world-mission.js';
import { deleteTestData, grantResearch, setTestResources } from '../helpers/fixtures.js';

const userId = randomUUID();
const secondUserId = randomUUID();
const botUserId = randomUUID();
const sectorIds: string[] = [];
let originStationId = '';
let secondStationId = '';
let botStationId = '';

const CARGO = { carbon: 500, titanium: 300, hydrogenium: 275 } satisfies ResourceMap;

const newSector = async (sectorX: number, sectorY: number) => {
  const id = await getDb().transaction((tx) => ensureSector(tx, sectorX, sectorY));
  sectorIds.push(id);
  return id;
};
const freeSlots = (sectorId: string) =>
  getDb()
    .select()
    .from(spawnSlots)
    .where(and(eq(spawnSlots.sectorId, sectorId), isNull(spawnSlots.stationId)));
const setSettlers = async (stationId: string, amount: number) => {
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId, spacecraftKey: SETTLER_KEY, amount })
    .onConflictDoUpdate({
      target: [stationSpacecrafts.stationId, stationSpacecrafts.spacecraftKey],
      set: { amount, lockedAmount: 0 },
    });
};
const settlerRow = async (stationId: string) =>
  (
    await getDb()
      .select({ amount: stationSpacecrafts.amount, lockedAmount: stationSpacecrafts.lockedAmount })
      .from(stationSpacecrafts)
      .where(
        and(
          eq(stationSpacecrafts.stationId, stationId),
          eq(stationSpacecrafts.spacecraftKey, SETTLER_KEY)
        )
      )
  )[0];
const resourcesOf = async (stationId: string) =>
  Object.fromEntries(
    (
      await getDb()
        .select({ key: stationResources.resourceKey, amount: stationResources.amount })
        .from(stationResources)
        .where(eq(stationResources.stationId, stationId))
    ).map((row) => [row.key, row.amount])
  );
const fleetOf = (stationId: string) =>
  getDb()
    .select({ key: stationSpacecrafts.spacecraftKey, amount: stationSpacecrafts.amount })
    .from(stationSpacecrafts)
    .where(eq(stationSpacecrafts.stationId, stationId))
    .orderBy(stationSpacecrafts.spacecraftKey);
const missionStatus = async (id: string) =>
  (
    await getDb()
      .select({ status: worldMissions.status })
      .from(worldMissions)
      .where(eq(worldMissions.id, id))
  )[0]?.status;
const arrive = (mission: { arrivesAt: string }) =>
  completeDueWorldMissions(new Date(Date.parse(mission.arrivesAt) + 1));

before(async () => {
  await runMigrations();
  await initDb();
  const suffix = randomUUID();
  await getDb()
    .insert(users)
    .values(
      [
        [userId, 'mission'],
        [secondUserId, 'mission2'],
        [botUserId, 'mission-bot'],
      ].map(([id, name]) => ({
        id: id!,
        username: `${name}-${suffix}`,
        email: `${name}-${suffix}@example.test`,
        passwordHash: 'not-used',
        ...(id === botUserId && { role: 'bot' as const }),
      }))
    );
  const expansion = { long_range_survey: 1, colony_logistics: 3, frontier_charter: 2 };
  await Promise.all([userId, secondUserId, botUserId].map((id) => grantResearch(id, expansion)));
  const settlement = await newSector(100, 100);
  originStationId = (await createStation(userId, { name: 'Mission Origin', sectorId: settlement }))
    .id;
  secondStationId = (
    await createStation(secondUserId, { name: 'Second Explorer', sectorId: settlement })
  ).id;
  botStationId = (
    await createStation(botUserId, { name: 'Bot Explorer', kind: 'bot', sectorId: settlement })
  ).id;
});

after(async () => {
  await deleteTestData({ userIds: [userId, secondUserId, botUserId], sectorIds });
  await closeDb();
});

test('the voyager drone costs resources, leaves the fleet alone and is spent on arrival', async () => {
  await setTestResources(originStationId, 1000);
  const fleetBefore = await fleetOf(originStationId);
  const mission = await startExpedition({
    userId,
    stationId: originStationId,
    sectorX: 101,
    sectorY: 100,
  });
  assert.equal(mission.spacecraftName, VOYAGER_DRONE.name);
  const left = await resourcesOf(originStationId);
  for (const [key, cost] of Object.entries(VOYAGER_DRONE.costs))
    assert.equal(left[key], 1000 - cost);
  assert.deepEqual(await fleetOf(originStationId), fleetBefore);

  assert.equal((await arrive(mission)).completed, 1);
  assert.equal(await missionStatus(mission.id), 'arrived');
  const [charted] = await getDb()
    .select({ id: sectors.id })
    .from(sectors)
    .where(and(eq(sectors.sectorX, 101), eq(sectors.sectorY, 100)));
  assert.ok(charted, 'the sector is known to everyone now');
  sectorIds.push(charted.id);
  // One way: nothing returns later.
  assert.equal((await completeDueWorldMissions(new Date('2100-01-01T00:00:00Z'))).completed, 0);
});

test('two drones launched at once pay the base price and the doubled one', async () => {
  const context = createRealtimeExecutionContext();
  // Long after the other launches here, so the price starts at its base.
  const at = context.at(new Date(Date.now() + 400 * 24 * 3_600_000));
  await setTestResources(secondStationId, 10_000);
  const launched = await Promise.all(
    [
      { sectorX: 99, sectorY: 100 },
      { sectorX: 100, sectorY: 99 },
    ].map((target) =>
      startExpedition({ userId: secondUserId, stationId: secondStationId, ...target }, at)
    )
  );
  const left = await resourcesOf(secondStationId);
  for (const [key, cost] of Object.entries(VOYAGER_DRONE.costs))
    assert.equal(left[key], 10_000 - 3 * cost, key);
  for (const { id } of launched)
    await getDb().delete(worldMissions).where(eq(worldMissions.id, id));
});

test('an expedition the station cannot pay for is rejected', async () => {
  await setTestResources(originStationId, 0);
  await assert.rejects(
    startExpedition({ userId, stationId: originStationId, sectorX: 99, sectorY: 100 }),
    { message: /^Insufficient / }
  );
});

test('simultaneous expeditions discover their shared target sector once', async () => {
  await Promise.all([
    // The first user's price has doubled since the drone above.
    setTestResources(originStationId, 2000),
    setTestResources(secondStationId, 1000),
  ]);
  const missions = await Promise.all([
    startExpedition({ userId, stationId: originStationId, sectorX: 100, sectorY: 101 }),
    startExpedition({
      userId: secondUserId,
      stationId: secondStationId,
      sectorX: 100,
      sectorY: 101,
    }),
  ]);
  const now = new Date(Math.max(...missions.map((mission) => Date.parse(mission.arrivesAt))) + 1);
  const completed = await Promise.all([
    completeDueWorldMissions(now),
    completeDueWorldMissions(now),
  ]);
  assert.equal(
    completed.reduce((sum, result) => sum + result.completed, 0),
    2
  );
  const discovered = await getDb()
    .select({ id: sectors.id })
    .from(sectors)
    .where(and(eq(sectors.sectorX, 100), eq(sectors.sectorY, 101)));
  assert.equal(discovered.length, 1);
  sectorIds.push(discovered[0]!.id);
  for (const mission of missions) assert.equal(await missionStatus(mission.id), 'arrived');
});

test('cargo below the minimum, above the settler hold or beyond the stock is rejected', async () => {
  const [slot] = await freeSlots(await newSector(111, 100));
  const start = (cargo: ResourceMap) =>
    startColonization({ userId, stationId: originStationId, slotId: slot!.id, cargo, name: 'No' });
  await setSettlers(originStationId, 1);
  await setTestResources(originStationId, { carbon: 5000, titanium: 5000, hydrogenium: 100 });

  await assert.rejects(start({ ...CARGO, carbon: 100 }), { message: /at least 250 carbon/ });
  await assert.rejects(start({ ...CARGO, carbon: 1500 }), { message: /at most/ });
  await assert.rejects(start(CARGO), { message: 'Insufficient hydrogenium' });
  assert.deepEqual(await settlerRow(originStationId), { amount: 1, lockedAmount: 0 });
  assert.equal((await resourcesOf(originStationId))['carbon'], 5000, 'nothing was paid');

  await setSettlers(originStationId, 0);
  await setTestResources(originStationId, 5000);
  await assert.rejects(start(CARGO), { message: 'No settler is available' });
});

test('a settler takes its cargo, reserves its slot and founds a colony without ships', async () => {
  const sectorId = await newSector(110, 100);
  const [slot] = await freeSlots(sectorId);
  await setSettlers(originStationId, 1);
  await setTestResources(originStationId, 2000);

  const mission = await startColonization({
    userId,
    stationId: originStationId,
    slotId: slot!.id,
    cargo: CARGO,
    name: 'Cargo Colony',
  });
  assert.deepEqual(mission.cargo, CARGO);
  assert.equal(mission.targetX, slot!.x);
  assert.deepEqual(await settlerRow(originStationId), { amount: 0, lockedAmount: 0 });
  const left = await resourcesOf(originStationId);
  for (const [key, amount] of Object.entries(CARGO)) assert.equal(left[key], 2000 - amount);

  // A slot with a settler on its way is not free for anyone else.
  await setSettlers(secondStationId, 1);
  await setTestResources(secondStationId, 2000);
  await assert.rejects(
    startColonization({
      userId: secondUserId,
      stationId: secondStationId,
      slotId: slot!.id,
      cargo: CARGO,
      name: 'Too Late',
    }),
    { message: 'This slot was just taken.' }
  );

  // Prefab Colonies counts at the landing, not at the launch.
  await grantResearch(userId, { prefab_colonies: 1 });
  assert.equal((await arrive(mission)).completed, 1);
  const [colony] = await getDb()
    .select()
    .from(stations)
    .where(and(eq(stations.userId, userId), eq(stations.sectorId, sectorId)));
  assert.ok(colony);
  assert.deepEqual([colony.x, colony.y], [slot!.x, slot!.y]);
  const stock = await resourcesOf(colony.id);
  const cargo: Record<string, number> = CARGO;
  for (const [key, amount] of Object.entries(stock)) assert.equal(amount, cargo[key] ?? 0, key);
  assert.ok(
    (await fleetOf(colony.id)).every((row) => row.amount === 0),
    'no ships come along'
  );
  // Defense upgrades share the table and start at 0; only the buildings are prefabricated.
  const levels = await getDb()
    .select({ key: stationBuildings.buildingKey, level: stationBuildings.level })
    .from(stationBuildings)
    .where(eq(stationBuildings.stationId, colony.id));
  const byKey = Object.fromEntries(levels.map((row) => [row.key, row.level]));
  for (const building of buildings) assert.equal(byKey[building.key], 5, building.key);
  const [landed] = await getDb().select().from(spawnSlots).where(eq(spawnSlots.id, slot!.id));
  assert.equal(landed?.stationId, colony.id);
  assert.equal((await arrive(mission)).completed, 0, 'founded once');
});

test('two settlers racing for one slot: one flies, the other keeps ship and cargo', async () => {
  const [slot] = await freeSlots(await newSector(112, 100));
  await Promise.all([
    setSettlers(originStationId, 1),
    setSettlers(secondStationId, 1),
    setTestResources(originStationId, 2000),
    setTestResources(secondStationId, 2000),
  ]);
  const results = await Promise.allSettled(
    [
      [userId, originStationId],
      [secondUserId, secondStationId],
    ].map(([user, station]) =>
      startColonization({
        userId: user!,
        stationId: station!,
        slotId: slot!.id,
        cargo: CARGO,
        name: 'Racer',
      })
    )
  );
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  const loser = results.findIndex((result) => result.status === 'rejected');
  const rejected = results[loser];
  assert.ok(rejected?.status === 'rejected');
  assert.match(String(rejected.reason), /just taken/);
  const loserStation = loser === 0 ? originStationId : secondStationId;
  assert.deepEqual(await settlerRow(loserStation), { amount: 1, lockedAmount: 0 });
  assert.equal((await resourcesOf(loserStation))['carbon'], 2000);
  const winner = results.find((result) => result.status === 'fulfilled')!;
  await getDb().delete(worldMissions).where(eq(worldMissions.id, winner.value.id));
});

test('bots colonize under the same limit and travel rules, and a destroyed origin still founds', async () => {
  // Colony Logistics without Frontier Charter: the home station and two settlers fill the limit.
  await grantResearch(botUserId, { colony_logistics: 1, frontier_charter: 0 });
  const sectorId = await newSector(113, 100);
  const [first, sameSector] = await freeSlots(sectorId);
  const [second] = await freeSlots(await newSector(115, 100));
  const [third] = await freeSlots(await newSector(116, 100));
  await setSettlers(botStationId, 3);
  await setTestResources(botStationId, 3000);
  const start = (slotId: string) =>
    startColonization({
      userId: botUserId,
      stationId: botStationId,
      slotId,
      cargo: CARGO,
      name: 'Bot Frontier',
    });
  const mission = await start(first!.id);
  await assert.rejects(start(sameSector!.id), { message: /already have a settler on its way/ });
  assert.deepEqual(await settlerRow(botStationId), { amount: 2, lockedAmount: 0 });
  const others = [await start(second!.id)];
  await assert.rejects(start(third!.id), { message: /Colony limit reached \(3\/3\)/ });
  // Only the first settler matters below; the others would arrive into later tests.
  await getDb()
    .delete(worldMissions)
    .where(
      inArray(
        worldMissions.id,
        others.map((other) => other.id)
      )
    );

  const [origin] = await getDb()
    .select({ x: stations.x, y: stations.y })
    .from(stations)
    .where(eq(stations.id, botStationId));
  const hours = (Date.parse(mission.arrivesAt) - Date.parse(mission.departedAt)) / 3_600_000;
  const expected = calcTravelHours(
    calcDistance(origin!, first!),
    requireSpacecraft(SETTLER_KEY).speed
  );
  assert.ok(Math.abs(hours - expected) < 1 / 3_600_000);

  await getDb().transaction(async (tx) => {
    await destroyStation(
      tx,
      { id: botStationId, userId: botUserId },
      createRealtimeExecutionContext()
    );
  });
  await arrive(mission);
  const colonies = await getDb()
    .select({ id: stations.id })
    .from(stations)
    .where(and(eq(stations.userId, botUserId), eq(stations.sectorId, sectorId)));
  assert.equal(colonies.length, 1);
});

test('a broken world mission is counted as failed without blocking the others', async () => {
  const db = getDb();
  const arrivesAt = new Date(Date.now() - 1_000);
  const base = {
    userId: secondUserId,
    originStationId: secondStationId,
    spacecraftKey: VOYAGER_DRONE.key,
    targetSectorX: 100,
    targetSectorY: 100,
    departedAt: new Date(arrivesAt.getTime() - 60_000),
    arrivesAt,
  };
  const [broken, healthy] = await db
    .insert(worldMissions)
    .values([
      { ...base, spacecraftKey: SETTLER_KEY, missionType: 'colonization', colonyName: null },
      { ...base, missionType: 'expedition' },
    ])
    .returning();

  const now = new Date();
  const result = await completeDueWorldMissions(now);
  assert.equal(result.failed, 1);
  assert.equal(await missionStatus(healthy!.id), 'arrived');

  // The broken mission waits 2 s, then 4 s, instead of failing on every tick.
  const failedAt = async (ms: number) =>
    (await completeDueWorldMissions(new Date(now.getTime() + ms))).failed;
  assert.equal(await failedAt(1_000), 0);
  assert.equal(await failedAt(2_000), 1);
  assert.equal(await failedAt(5_000), 0);
  assert.equal(await failedAt(6_000), 1);
  const [retried] = await db.select().from(worldMissions).where(eq(worldMissions.id, broken!.id));
  assert.equal(retried?.settleFailures, 3);
  await db.delete(worldMissions).where(eq(worldMissions.id, broken!.id));
});

test('colonization arrival waits for a start holding the user lock', async () => {
  const db = getDb();
  const sectorId = await newSector(114, 100);
  const [slot, other] = await freeSlots(sectorId);
  await setSettlers(secondStationId, 2);
  await setTestResources(secondStationId, 3000);
  const start = (slotId: string, name: string) =>
    startColonization({
      userId: secondUserId,
      stationId: secondStationId,
      slotId,
      cargo: CARGO,
      name,
    });
  const colonization = await start(slot!.id, 'Raced Colony');
  const colonyStations = () =>
    db
      .select({ id: stations.id })
      .from(stations)
      .where(and(eq(stations.userId, secondUserId), eq(stations.sectorId, sectorId)));

  let release!: () => void;
  let locked!: () => void;
  const lockTaken = new Promise<void>((resolve) => (locked = resolve));
  const holder = db.transaction(async (tx) => {
    await lockUserWorldMissions(tx, secondUserId);
    locked();
    await new Promise<void>((resolve) => (release = resolve));
  });
  await lockTaken;
  const arrival = arrive(colonization);
  try {
    await sleep(200);
    assert.equal(await missionStatus(colonization.id), 'traveling');
    assert.equal((await colonyStations()).length, 0);
  } finally {
    release();
  }
  await holder;
  await arrival;
  assert.equal((await colonyStations()).length, 1);
  await assert.rejects(start(other!.id, 'Second Raced Colony'), {
    message: 'You already have a station there',
  });
});
