import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, afterEach, before, test } from 'node:test';
import { eq, sql } from 'drizzle-orm';
import {
  calculateCrewCapacity,
  calculateCrewUsage,
  spacecrafts,
} from '@orions-frontier/game-config';
import type { CrewBuilding } from '@orions-frontier/shared';
import { closeDb, getDb, initDb, type Tx } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { queuedJobs } from '../../src/lib/db/schema/queued-jobs.js';
import { spacecraftBuildOrders } from '../../src/lib/db/schema/spacecraft-build-orders.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { stationResources } from '../../src/lib/db/schema/station-resources.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import { advanceStationQueue } from '../../src/services/station/construction.js';
import {
  createTestSector,
  createTestUser,
  deleteTestData,
  grantResearch,
} from '../helpers/fixtures.js';

const MIGRATION = readFileSync(
  new URL('../../src/lib/db/migrations/0064_dock_and_hangar.sql', import.meta.url),
  'utf8'
).split('--> statement-breakpoint');

const userIds: string[] = [];
let sectorId = '';

before(async () => {
  await runMigrations();
  await initDb();
  sectorId = (await createTestSector()).id;
});

afterEach(() => deleteTestData({ userIds: userIds.splice(0) }));

after(async () => {
  await deleteTestData({ sectorIds: [sectorId] });
  await closeDb();
});

async function addUser(fleetCoordination = 0) {
  const { id } = await createTestUser();
  userIds.push(id);
  if (fleetCoordination > 0) await grantResearch(id, { fleet_coordination: fleetCoordination });
  return id;
}

class Rollback extends Error {}

/** Runs the changeover on a world from before it, then takes everything back. */
async function changeover(prepare: (tx: Tx) => Promise<void>, check: (tx: Tx) => Promise<void>) {
  await assert.rejects(
    getDb().transaction(async (tx) => {
      // The migrated schema has both buildings; the old world knew only the Hangar.
      await tx.delete(stationBuildings).where(eq(stationBuildings.buildingKey, 'dock'));
      await tx.delete(stationBuildings).where(eq(stationBuildings.buildingKey, 'hangar'));
      await prepare(tx);
      for (const statement of MIGRATION) await tx.execute(sql.raw(statement));
      await check(tx);
      throw new Rollback();
    }),
    Rollback
  );
}

interface OldStation {
  userId: string;
  hangar: number;
  ships?: Record<string, number>;
  /** Of `ships`, all of these are away. */
  away?: string[];
  queued?: Record<string, number>;
}

/** Bulk inserts of stations as they were before the changeover; returns their ids in order. */
async function insertOldStations(tx: Tx, old: OldStation[]) {
  const rows = old.map((station) => ({ ...station, id: randomUUID() }));
  await tx.insert(stations).values(
    rows.map(({ id, userId }) => ({
      id,
      userId,
      sectorId,
      name: 'Old Station',
      x: 0,
      y: 0,
      chunkX: 0,
      chunkY: 0,
    }))
  );
  await tx
    .insert(stationBuildings)
    .values(
      rows.map(({ id, hangar }) => ({ stationId: id, buildingKey: 'hangar', level: hangar }))
    );
  const fleets = rows.flatMap(({ id, ships = {}, away = [] }) =>
    Object.entries(ships).map(([spacecraftKey, amount]) => ({
      stationId: id,
      spacecraftKey,
      amount,
      lockedAmount: away.includes(spacecraftKey) ? amount : 0,
    }))
  );
  if (fleets.length > 0) await tx.insert(stationSpacecrafts).values(fleets);
  const orders = rows.flatMap(({ id, queued = {} }) =>
    Object.entries(queued).map(([spacecraftKey, amount]) => ({
      stationId: id,
      spacecraftKey,
      amount,
      orderedAmount: amount,
      unitCost: [],
      nextAt: new Date(),
      endsAt: new Date(),
    }))
  );
  if (orders.length > 0) await tx.insert(spacecraftBuildOrders).values(orders);
  return rows.map(({ id }) => id);
}

const levelsOf = async (tx: Tx, stationId: string) =>
  Object.fromEntries(
    (await tx.select().from(stationBuildings).where(eq(stationBuildings.stationId, stationId))).map(
      ({ buildingKey, level }) => [buildingKey, level]
    )
  );

test('every station gets the levels its fleet needs, ships away and in the queue included', async () => {
  const userId = await addUser();
  let ids: string[] = [];
  await changeover(
    async (tx) => {
      ids = await insertOldStations(tx, [
        { userId, hangar: 10, ships: { mole: 180, merlin: 80 } },
        { userId, hangar: 7, ships: { mole: 90, merlin: 30 } },
        { userId, hangar: 1, ships: { mole: 1 } },
        // Full of miners: 453 places of the old Hangar 10 do not fit the 399 of a Dock 10.
        { userId, hangar: 10, ships: { mole: 226 } },
        // 20 Merlins fit level 1; the one more is only queued, and the fleet is away.
        { userId, hangar: 2, ships: { merlin: 20 }, away: ['merlin'], queued: { merlin: 1 } },
        // 22 places fit Dock 1, one more Mole needs Dock 2.
        { userId, hangar: 1, ships: { mole: 11 }, away: ['mole'], queued: { mole: 1 } },
      ]);
    },
    async (tx) => {
      const levels = await Promise.all(ids.map((id) => levelsOf(tx, id)));
      assert.deepEqual(levels, [
        { dock: 10, hangar: 5 },
        { dock: 7, hangar: 2 },
        { dock: 1, hangar: 1 },
        { dock: 11, hangar: 1 },
        { dock: 2, hangar: 2 },
        { dock: 2, hangar: 1 },
      ]);
    }
  );
});

test('the changeover knows every ship and rounds capacities like the game, with Fleet Coordination', async () => {
  const lowestLevel = (building: CrewBuilding, crew: number, factor: number) => {
    let level = 1;
    while (level < 20 && calculateCrewCapacity(building, level, factor) < crew) level += 1;
    return level;
  };
  const cases: (OldStation & { dock: number; newHangar: number })[] = [];
  for (let research = 0; research <= 5; research += 1) {
    const userId = await addUser(research);
    const factor = 1 + (research * 5) / 100;
    const add = (ships: Record<string, number>) => {
      const fleet = Object.entries(ships).map(([spacecraftKey, amount]) => ({
        spacecraftKey,
        amount,
      }));
      cases.push({
        userId,
        hangar: 1,
        ships,
        dock: lowestLevel('dock', calculateCrewUsage('dock', fleet), factor),
        newHangar: lowestLevel('hangar', calculateCrewUsage('hangar', fleet), factor),
      });
    };
    for (let level = 1; level <= 20; level += 1) {
      // Exactly full, and one ship more.
      const moles = Math.floor(calculateCrewCapacity('dock', level, factor) / 2);
      const merlins = calculateCrewCapacity('hangar', level, factor);
      add({ mole: moles, merlin: merlins });
      add({ mole: moles + 1, merlin: merlins + 1 });
    }
    if (research === 0) for (const { key } of spacecrafts) add({ [key]: 7 });
  }
  let ids: string[] = [];
  await changeover(
    async (tx) => {
      ids = await insertOldStations(tx, cases);
    },
    async (tx) => {
      const rows = await tx.select().from(stationBuildings);
      const level = new Map(rows.map((row) => [`${row.stationId}:${row.buildingKey}`, row.level]));
      for (const [index, { ships, dock, newHangar }] of cases.entries()) {
        const id = ids[index]!;
        assert.deepEqual(
          { dock: level.get(`${id}:dock`), hangar: level.get(`${id}:hangar`) },
          { dock, hangar: newHangar },
          JSON.stringify(ships)
        );
      }
    }
  );
});

test('a running upgrade and waiting jobs move to the Dock; a raised Dock refunds what no longer follows', async () => {
  const userId = await addUser();
  const upgradeEndsAt = new Date('2030-01-01T10:00:00.000Z');
  const now = new Date('2030-01-01T09:00:00.000Z');
  const paid = [{ resourceKey: 'carbon' as const, amount: 500 }];
  let ids: string[] = [];
  await changeover(
    async (tx) => {
      ids = await insertOldStations(tx, [
        { userId, hangar: 3, ships: { mole: 1 } },
        { userId, hangar: 3, ships: { mole: 33 } },
      ]);
      for (const stationId of ids) {
        await tx
          .update(stationBuildings)
          .set({ upgradeEndsAt, upgradePaidCost: paid })
          .where(eq(stationBuildings.stationId, stationId));
        await tx
          .insert(stationResources)
          .values({ stationId, resourceKey: 'carbon' as const, amount: 0 });
        await tx.insert(stationBuildings).values({ stationId, buildingKey: 'warehouse', level: 1 });
        await tx.insert(queuedJobs).values({
          userId,
          stationId,
          kind: 'building',
          key: 'hangar',
          targetLevel: 5,
          paidCost: paid,
        });
      }
    },
    async (tx) => {
      for (const [index, expected] of [
        { dock: 3, dropped: 0, carbon: 0, jobs: ['dock'] },
        { dock: 4, dropped: 1, carbon: 500, jobs: [] },
      ].entries()) {
        const stationId = ids[index]!;
        const buildings = await tx
          .select()
          .from(stationBuildings)
          .where(eq(stationBuildings.stationId, stationId));
        const dock = buildings.find(({ buildingKey }) => buildingKey === 'dock');
        assert.equal(dock?.level, expected.dock);
        assert.deepEqual(dock.upgradeEndsAt, upgradeEndsAt);
        assert.deepEqual(dock.upgradePaidCost, paid);
        const hangar = buildings.find(({ buildingKey }) => buildingKey === 'hangar');
        assert.deepEqual([hangar?.level, hangar?.upgradeEndsAt], [1, null]);

        const { dropped } = await advanceStationQueue(tx, { id: stationId, userId }, now);
        assert.equal(dropped.length, expected.dropped);
        const jobs = await tx.select().from(queuedJobs).where(eq(queuedJobs.stationId, stationId));
        assert.deepEqual(
          jobs.map(({ key }) => key),
          expected.jobs
        );
        const [stock] = await tx
          .select()
          .from(stationResources)
          .where(eq(stationResources.stationId, stationId));
        assert.equal(stock?.amount, expected.carbon);
      }
    }
  );
});
