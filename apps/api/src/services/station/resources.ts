import { getDb, type QueryDb, type Tx } from '../../lib/db/index.js';
import {
  insertStationResource,
  insertStationResources,
  listOwnedStationResources,
  listStationResources,
  listStationResourcesInKeyOrderForUpdate,
  listStockOfActiveStations,
  setStationResourceAmount,
} from './repositories/station-resources.js';
import { findBuildingLevel } from './repositories/station-buildings.js';
import { findOwnedStation, findStationForUpdate } from './repositories/stations.js';
import { listMiningDeliveriesSince } from '../fleet/index.js';
import { listStationSpacecraftIds } from './repositories/station-spacecrafts.js';
import {
  getStationResearchModifiers,
  listUserResearchByUsers,
  toResearchLevels,
} from '../research/index.js';
import {
  calculateStorageCapacity,
  researchModifiers,
  STARTING_RESOURCES,
} from '@orions-frontier/game-config';
import {
  isOneOf,
  AppError,
  ErrorCode,
  entriesOf,
  resourceKeys,
  type ResourceKey,
  type ResourceMap,
} from '@orions-frontier/shared';
import {
  createRealtimeExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';

const INITIAL_RESOURCES: ResourceMap = STARTING_RESOURCES;

type SeedDb = Pick<ReturnType<typeof getDb>, 'insert'>;

// Seed resources for a newly created station

export const seedStationResources = async (
  stationId: string,
  db: SeedDb = getDb(),
  amounts: ResourceMap = INITIAL_RESOURCES
): Promise<void> => {
  const rows = resourceKeys.map((resourceKey) => ({
    stationId,
    resourceKey,
    amount: amounts[resourceKey] ?? 0,
  }));

  await insertStationResources(db, rows);
};

export const getStationResources = async (
  userId: string,
  stationId: string
): Promise<ResourceMap> => {
  const db = getDb();
  const rows = await listOwnedStationResources(db, stationId, userId);
  if (rows.length === 0) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');

  return rows.reduce<ResourceMap>((acc, row) => {
    const key = row.resource.resourceKey;
    acc[key] = row.resource.amount;
    return acc;
  }, {});
};

export const getStationStorageCapacity = async (stationId: string): Promise<number> => {
  const db = getDb();
  const [warehouseLevel, { storage }] = await Promise.all([
    findBuildingLevel(db, stationId, 'warehouse'),
    getStationResearchModifiers(db, stationId),
  ]);
  return calculateStorageCapacity(warehouseLevel ?? 0, storage);
};

export interface StationStorage {
  userId: string;
  /** Per resource. */
  capacity: number;
  resources: ResourceMap;
}

/**
 * Stock and capacity of every standing station.
 * known-limit: loads all stations into memory; aggregate in SQL once there are thousands.
 */
export async function listStationStorages(db: QueryDb): Promise<StationStorage[]> {
  const stock = await listStockOfActiveStations(db);
  const research = await listUserResearchByUsers(db, [...new Set(stock.map((row) => row.userId))]);
  const levelsOf = new Map<string, typeof research>();
  for (const row of research) levelsOf.set(row.userId, [...(levelsOf.get(row.userId) ?? []), row]);

  const storages = new Map<string, StationStorage>();
  for (const { stationId, userId, warehouseLevel, resourceKey, amount } of stock) {
    let storage = storages.get(stationId);
    if (!storage) {
      const modifiers = researchModifiers(toResearchLevels(levelsOf.get(userId) ?? []));
      const capacity = calculateStorageCapacity(warehouseLevel ?? 0, modifiers.storage);
      storage = { userId, capacity, resources: {} };
      storages.set(stationId, storage);
    }
    storage.resources[resourceKey] = amount;
  }
  return [...storages.values()];
}

/**
 * Credits as much cargo as fits into each resource's warehouse allocation.
 * Resource rows are locked in a stable order so concurrent arrivals cannot
 * exceed capacity.
 */
export const creditStationResources = async (
  tx: Tx,
  stationId: string,
  cargo: ResourceMap
): Promise<ResourceMap> => {
  const invalidKey = Object.keys(cargo).find((key) => !isOneOf(resourceKeys, key));
  if (invalidKey) throw new Error(`Unknown resource '${invalidKey}'`);

  await findStationForUpdate(tx, stationId);

  const warehouseLevel = await findBuildingLevel(tx, stationId, 'warehouse');
  const { storage } = await getStationResearchModifiers(tx, stationId);
  const capacity = calculateStorageCapacity(warehouseLevel ?? 0, storage);
  const rows = await listStationResourcesInKeyOrderForUpdate(tx, stationId);
  const amounts = new Map(rows.map((row) => [row.resourceKey, row.amount]));
  const credited: ResourceMap = {};

  for (const resourceKey of resourceKeys) {
    const requested = cargo[resourceKey] ?? 0;
    if (requested <= 0) continue;
    const current = amounts.get(resourceKey) ?? 0;
    const accepted = Math.min(requested, Math.max(0, capacity - current));
    if (accepted <= 0) continue;

    const updated = await setStationResourceAmount(tx, stationId, resourceKey, current + accepted);
    if (!updated) {
      await insertStationResource(tx, { stationId, resourceKey, amount: current + accepted });
    }
    amounts.set(resourceKey, current + accepted);
    credited[resourceKey] = accepted;
  }

  return credited;
};

/** Removes the stock above the capacity, after the Warehouse lost levels, and returns it. */
export const takeStorageOverflow = async (tx: Tx, stationId: string): Promise<ResourceMap> => {
  const warehouseLevel = await findBuildingLevel(tx, stationId, 'warehouse');
  const { storage } = await getStationResearchModifiers(tx, stationId);
  const capacity = calculateStorageCapacity(warehouseLevel ?? 0, storage);
  const overflow: ResourceMap = {};
  for (const row of await listStationResourcesInKeyOrderForUpdate(tx, stationId)) {
    if (row.amount <= capacity || !isOneOf(resourceKeys, row.resourceKey)) continue;
    overflow[row.resourceKey] = row.amount - capacity;
    await setStationResourceAmount(tx, stationId, row.resourceKey, capacity);
  }
  return overflow;
};

/** Resources the station still has warehouse room for; Smart Miners skip the rest. */
export const resourcesWithRoom = async (
  tx: Tx,
  stationId: string,
  keys: ResourceKey[]
): Promise<ResourceKey[]> => {
  const warehouseLevel = await findBuildingLevel(tx, stationId, 'warehouse');
  const { storage } = await getStationResearchModifiers(tx, stationId);
  const capacity = calculateStorageCapacity(warehouseLevel ?? 0, storage);
  const amounts = new Map(
    (await listStationResources(tx, stationId)).map((row) => [row.resourceKey, row.amount])
  );
  return keys.filter((key) => (amounts.get(key) ?? 0) < capacity);
};

// Get actual mining deliveries during the last hour.

export const getDeliveredResourceRates = async (
  userId: string,
  stationId: string,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<ResourceMap> => {
  const db = getDb();
  const station = await findOwnedStation(db, stationId, userId);
  if (!station) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');

  const ssRows = await listStationSpacecraftIds(db, stationId);

  if (ssRows.length === 0) return {};

  const ssIds = ssRows.map((s) => s.id);

  // Look at all arrived trips heading TO station in the last hour
  const oneHourAgo = new Date(context.now.getTime() - 3_600_000);
  const arrivedTrips = await listMiningDeliveriesSince(db, ssIds, oneHourAgo);

  // Sum up all delivered resources and express as /h
  // (all trips are within the 1-hour window, so sum = effective rate)
  const delivered: ResourceMap = {};
  for (const trip of arrivedTrips) {
    if (!trip.cargoManifest) continue;
    for (const [key, amount] of entriesOf(trip.cargoManifest)) {
      delivered[key] = (delivered[key] ?? 0) + amount;
    }
  }

  return delivered;
};
