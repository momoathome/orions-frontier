import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import { calculateStorageCapacity } from '@orions-frontier/game-config';
import { AppError, type ResourceKey } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationResources } from '../../src/lib/db/schema/station-resources.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { transportRoutes } from '../../src/lib/db/schema/transport-routes.js';
import { findBuildingLevel } from '../../src/services/station/index.js';
import { destroyStation } from '../../src/services/combat/destruction.js';
import { resolveGameExecutionContext } from '../../src/lib/game-execution-context.js';
import {
  createTransportRoute,
  deleteUserTransportRoute,
  listTransportRoutes,
  startTransport,
} from '../../src/services/transport/index.js';
import { settleTripArrival } from '../../src/services/transport/trip-arrivals.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  setTestResources,
} from '../helpers/fixtures.js';

const userIds: string[] = [];
const sectorIds: string[] = [];

before(async () => {
  await runMigrations();
  await initDb();
});

after(async () => {
  await deleteTestData({ userIds, sectorIds });
  await closeDb();
});

const rejects = (promise: Promise<unknown>, message: RegExp) =>
  assert.rejects(
    promise,
    (error: unknown) => error instanceof AppError && message.test(error.message)
  );

/** A player with two stations and 4 Couriers at the first; a stranger with one station. */
async function setup() {
  const [owner, stranger] = await Promise.all([createTestUser(), createTestUser()]);
  userIds.push(owner.id, stranger.id);
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const [home, colony, foreign] = await Promise.all([
    createTestStation({ userId: owner.id, sectorId: sector.id, name: 'Home' }),
    createTestStation({ userId: owner.id, sectorId: sector.id, name: 'Colony', x: 300 }),
    createTestStation({ userId: stranger.id, sectorId: sector.id, name: 'Foreign', x: 600 }),
  ]);
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId: home.id, spacecraftKey: 'courier', amount: 4 });
  await setTestResources(home.id, 0);
  await setTestResources(colony.id, 0);
  await setTestResources(home.id, { carbon: 2_000, titanium: 1_000 });
  return { owner: owner, stranger: stranger, home, colony, foreign };
}

async function stock(stationId: string, resourceKey: ResourceKey) {
  const [row] = await getDb()
    .select()
    .from(stationResources)
    .where(
      and(eq(stationResources.stationId, stationId), eq(stationResources.resourceKey, resourceKey))
    );
  return row?.amount ?? 0;
}

async function couriers(stationId: string) {
  const [row] = await getDb()
    .select()
    .from(stationSpacecrafts)
    .where(
      and(
        eq(stationSpacecrafts.stationId, stationId),
        eq(stationSpacecrafts.spacecraftKey, 'courier')
      )
    );
  return row!;
}

async function trip(id: string) {
  const [row] = await getDb().select().from(spacecraftTrips).where(eq(spacecraftTrips.id, id));
  return row!;
}

/** Settles the trip and returns the leg it started. */
async function settle(id: string) {
  const row = await trip(id);
  assert.equal((await settleTripArrival(row)).settled, true);
  const [next] = await getDb()
    .select()
    .from(spacecraftTrips)
    .where(
      and(
        eq(spacecraftTrips.stationSpacecraftId, row.stationSpacecraftId),
        eq(spacecraftTrips.status, 'traveling'),
        eq(spacecraftTrips.fromId, row.toId),
        eq(spacecraftTrips.departedAt, row.arrivesAt)
      )
    );
  return next;
}

test('a transport delivers to an own station and the freighters come home', async () => {
  const { owner, home, colony } = await setup();
  const shipment = await startTransport({
    userId: owner.id,
    stationId: home.id,
    targetStationId: colony.id,
    spacecraftKey: 'courier',
    amount: 2,
    cargo: { carbon: 600, titanium: 300 },
  });
  // The cargo leaves on departure; the freighters are away.
  assert.equal(await stock(home.id, 'carbon'), 1_400);
  assert.equal((await couriers(home.id)).lockedAmount, 2);

  const back = await settle(shipment.tripId);
  assert.equal(await stock(colony.id, 'carbon'), 600);
  assert.equal(await stock(colony.id, 'titanium'), 300);
  assert.equal(back!.purpose, 'transport_return');
  assert.equal(back!.cargoManifest, null);
  // Settling twice credits nothing more.
  assert.equal((await settleTripArrival(await trip(shipment.tripId))).settled, false);
  assert.equal(await stock(colony.id, 'carbon'), 600);

  assert.equal(await settle(back!.id), undefined);
  assert.equal((await couriers(home.id)).lockedAmount, 0);
});

test('transports go only to own stations and never past the hold or the stock', async () => {
  const { owner, stranger, home, colony, foreign } = await setup();
  const base = {
    userId: owner.id,
    stationId: home.id,
    targetStationId: colony.id,
    spacecraftKey: 'courier',
    amount: 1,
  };
  await rejects(
    startTransport({ ...base, targetStationId: foreign.id, cargo: { carbon: 1 } }),
    /own stations/
  );
  await rejects(
    startTransport({ ...base, targetStationId: home.id, cargo: { carbon: 1 } }),
    /another station/
  );
  await rejects(
    startTransport({ ...base, userId: stranger.id, cargo: { carbon: 1 } }),
    /not found/
  );
  await rejects(
    startTransport({ ...base, spacecraftKey: 'mole', cargo: { carbon: 1 } }),
    /freighters/
  );
  await rejects(startTransport({ ...base, cargo: { carbon: 501 } }), /hold only 500/);
  await rejects(
    startTransport({ ...base, amount: 4, cargo: { titanium: 1_001 } }),
    /Not enough titanium/
  );
  await rejects(
    startTransport({ ...base, amount: 5, cargo: { carbon: 1 } }),
    /Not enough freighters/
  );
  // Nothing was taken by the refused attempts.
  assert.equal(await stock(home.id, 'titanium'), 1_000);
  assert.equal((await couriers(home.id)).lockedAmount, 0);
});

test('concurrent transports never spend more than the station holds', async () => {
  const { owner, home, colony } = await setup();
  const send = () =>
    startTransport({
      userId: owner.id,
      stationId: home.id,
      targetStationId: colony.id,
      spacecraftKey: 'courier',
      amount: 2,
      cargo: { titanium: 700 },
    });
  const results = await Promise.allSettled([send(), send()]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(await stock(home.id, 'titanium'), 300);
  assert.equal((await couriers(home.id)).lockedAmount, 2);
});

test('what the target cannot store flies back and lands at home', async () => {
  const { owner, home, colony } = await setup();
  const capacity = calculateStorageCapacity(
    (await findBuildingLevel(getDb(), colony.id, 'warehouse')) ?? 0
  );
  await setTestResources(colony.id, { carbon: capacity - 300 });
  const shipment = await startTransport({
    userId: owner.id,
    stationId: home.id,
    targetStationId: colony.id,
    spacecraftKey: 'courier',
    amount: 1,
    cargo: { carbon: 500 },
  });
  const back = await settle(shipment.tripId);
  assert.equal(await stock(colony.id, 'carbon'), capacity);
  assert.deepEqual(back!.cargoManifest, { carbon: 200 });
  await settle(back!.id);
  assert.equal(await stock(home.id, 'carbon'), 1_500 + 200);
});

test('a destroyed target sends the whole cargo back and ends its routes', async () => {
  const { owner, home, colony } = await setup();
  const shipment = await startTransport({
    userId: owner.id,
    stationId: home.id,
    targetStationId: colony.id,
    spacecraftKey: 'courier',
    amount: 1,
    cargo: { carbon: 400 },
  });
  await createTransportRoute({
    userId: owner.id,
    stationId: home.id,
    targetStationId: colony.id,
    spacecraftKey: 'courier',
    amount: 1,
    resourceKey: 'titanium',
    keepAmount: 0,
  });
  await getDb().transaction((tx) =>
    destroyStation(tx, { id: colony.id, userId: owner.id }, resolveGameExecutionContext())
  );
  assert.deepEqual(await listTransportRoutes(owner.id), []);
  const back = await settle(shipment.tripId);
  assert.deepEqual(back!.cargoManifest, { carbon: 400 });
  await settle(back!.id);
  assert.equal(await stock(home.id, 'carbon'), 2_000);
});

test('a route shuttles the stock above the kept amount until it is ended', async () => {
  const { owner, stranger, home, colony } = await setup();
  const [route] = await createTransportRoute({
    userId: owner.id,
    stationId: home.id,
    targetStationId: colony.id,
    spacecraftKey: 'courier',
    amount: 1,
    resourceKey: 'carbon',
    keepAmount: 1_200,
  });
  assert.equal(route!.resourceKey, 'carbon');
  // 2,000 Carbon, 1,200 kept: the first leg loads a full hold of 500.
  assert.equal(await stock(home.id, 'carbon'), 1_500);
  const [first] = await getDb()
    .select()
    .from(spacecraftTrips)
    .where(eq(spacecraftTrips.routeId, route!.id));
  assert.deepEqual(first!.cargoManifest, { carbon: 500 });

  const back = await settle(first!.id);
  const second = await settle(back!.id);
  // Back home it loads the 300 left above the kept amount and flies again.
  assert.equal(second!.purpose, 'transport');
  assert.deepEqual(second!.cargoManifest, { carbon: 300 });
  assert.equal(await stock(home.id, 'carbon'), 1_200);
  assert.equal(await stock(colony.id, 'carbon'), 500);

  await rejects(deleteUserTransportRoute(stranger.id, route!.id), /not found/);
  assert.deepEqual(await deleteUserTransportRoute(owner.id, route!.id), []);
  const lastBack = await settle(second!.id);
  assert.equal(await settle(lastBack!.id), undefined);
  assert.equal((await couriers(home.id)).lockedAmount, 0);
  assert.equal(await stock(colony.id, 'carbon'), 800);
  assert.equal(
    (await getDb().select().from(transportRoutes).where(eq(transportRoutes.id, route!.id))).length,
    0
  );
});
