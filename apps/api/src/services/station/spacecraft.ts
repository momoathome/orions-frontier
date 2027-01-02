import { getDb } from '../../lib/db/index.js';
import { publishUserEvent } from '../../lib/realtime.js';
import {
  addDockedSpacecraft,
  insertStationSpacecraftIfMissing,
  insertStationSpacecrafts,
  listSpacecraftAmounts,
  listStationSpacecrafts,
  listUsedSpacecraftKeys,
} from './repositories/station-spacecrafts.js';
import {
  deleteBuildOrderBefore,
  insertBuildOrder,
  listBuildOrderAmounts,
  listBuildOrders,
  listBuildSlotEnds,
  updateBuildOrderTimes,
  type BuildOrderRow,
} from './repositories/spacecraft-build-orders.js';
import { listStationResources, payStationCosts } from './repositories/station-resources.js';
import { listBuildingLevels } from './repositories/station-buildings.js';
import { findOwnedStationForUpdate } from './repositories/stations.js';
import {
  calculateCrewCapacity,
  calculateCrewUsage,
  calculateShipyardBuildBonus,
  durationFactor,
  getBuilding,
  getSpacecraft,
  requirementBlockers,
  requireSpacecraft,
  researchModifiers,
  spacecrafts,
} from '@orions-frontier/game-config';
import type {
  CrewBuilding,
  CrewPlaces,
  ResourceKey,
  ResourceMap,
  StationSpacecraftWithDefinition,
} from '@orions-frontier/shared';
import { required, AppError, ErrorCode, QUEUE_LIMIT } from '@orions-frontier/shared';
import type { QueryDb, Tx } from '../../lib/db/index.js';
import { listStationOwnerResearch, toResearchLevels } from '../research/index.js';
import { describeBlockers } from './research-queue.js';
import { toBuildingLevels } from './research-queue.js';
import { creditStationResources } from './resources.js';
import {
  createRealtimeExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';

/** Owner research and this station's building levels: what decides which ships it can build. */
async function loadUnlockState(db: QueryDb, stationId: string) {
  const [research, buildings] = await Promise.all([
    listStationOwnerResearch(db, stationId),
    listBuildingLevels(db, stationId),
  ]);
  const levels = toResearchLevels(research);
  return {
    research: levels,
    buildings: toBuildingLevels(buildings),
    modifiers: researchModifiers(levels),
  };
}

export const getStationSpacecrafts = async (
  stationId: string
): Promise<StationSpacecraftWithDefinition[]> => {
  const db = getDb();

  const unlocks = await loadUnlockState(db, stationId);
  const definitions = [...spacecrafts];
  const stationRows = await listStationSpacecrafts(db, stationId);
  const stationRowByDefinition = new Map(stationRows.map((row) => [row.spacecraftKey, row]));

  // Load build orders for all definitions in this station
  const buildOrderRows = await listBuildOrders(db, stationId);

  // A slot builds its orders one after another: each starts when the one before it ends.
  const startedAt = new Map<string, Date>();
  const slotEnds = new Map<number, number>();
  for (const order of [...buildOrderRows].sort((a, b) => a.endsAt.getTime() - b.endsAt.getTime())) {
    startedAt.set(
      order.id,
      new Date(Math.max(slotEnds.get(order.slot) ?? 0, order.createdAt.getTime()))
    );
    slotEnds.set(order.slot, order.endsAt.getTime());
  }

  const buildOrdersByKey = buildOrderRows.reduce<Record<string, BuildOrderRow[]>>((acc, o) => {
    (acc[o.spacecraftKey] ??= []).push(o);
    return acc;
  }, {});

  // Sort definitions by role and then by cumulative attack+defense.
  const ROLE_ORDER = ['miner', 'salvager', 'fighter'];

  definitions.sort((a, b) => {
    const ra = ROLE_ORDER.indexOf(a.role);
    const rb = ROLE_ORDER.indexOf(b.role);
    const ia = ra === -1 ? Number.MAX_SAFE_INTEGER : ra;
    const ib = rb === -1 ? Number.MAX_SAFE_INTEGER : rb;
    if (ia !== ib) return ia - ib;

    const sa = a.attack + a.defense;
    const sb = b.attack + b.defense;
    return sa - sb; // lower combined stats first
  });

  return definitions.map((def) => {
    const stationRow = stationRowByDefinition.get(def.key);
    return {
      definition: def,
      blockers: requirementBlockers(def.requirements, unlocks.research, unlocks.buildings),
      amount: stationRow?.amount ?? 0,
      lockedAmount: stationRow?.lockedAmount ?? 0,
      buildOrders: (buildOrdersByKey[def.key] ?? []).map((o) => ({
        id: o.id,
        amount: o.amount,
        startedAt: (startedAt.get(o.id) ?? o.createdAt).toISOString(),
        endsAt: o.endsAt.toISOString(),
      })),
    };
  });
};

// Seed initial spacecrafts for a newly created station

// One Mole: the beginner missions lead to the second (built) and third (reward).
const INITIAL_SPACECRAFTS: { key: string; amount: number }[] = [{ key: 'mole', amount: 1 }];

type SeedDb = Pick<ReturnType<typeof getDb>, 'insert'>;

export const seedStationSpacecrafts = async (
  stationId: string,
  db: SeedDb = getDb(),
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<void> => {
  await insertStationSpacecrafts(
    db,
    INITIAL_SPACECRAFTS.map((spacecraft) => ({
      id: context.nextId('station-spacecraft'),
      stationId,
      spacecraftKey: spacecraft.key,
      amount: spacecraft.amount,
      lockedAmount: 0,
      createdAt: context.now,
      updatedAt: context.now,
    }))
  );
};

// Build spacecrafts

export interface BuildOrder {
  spacecraftKey: string;
  amount: number;
}

/** Build time factor of the Shipyard bonus and Fabrication Lines, which add up. */
const shipBuildFactor = (shipyardLevel: number, shipBuildBonus: number) =>
  durationFactor(calculateShipyardBuildBonus(shipyardLevel) + shipBuildBonus);

/** Production slots and build time factor, as the shipyard applies them to new orders. */
export const getStationShipyard = async (stationId: string) => {
  const unlocks = await loadUnlockState(getDb(), stationId);
  const shipyardLevel = unlocks.buildings.shipyard ?? 0;
  return {
    productionSlots: unlocks.modifiers.shipSlots,
    buildTimeFactor: shipBuildFactor(shipyardLevel, unlocks.modifiers.shipBuildBonus),
  };
};

/** Crew places of the station's Dock and Hangar. */
export async function getStationCrew(stationId: string): Promise<Record<CrewBuilding, CrewPlaces>> {
  const db = getDb();
  const { dock, hangar } = await loadCrew(db, stationId, await loadUnlockState(db, stationId));
  return { dock, hangar };
}

/** Validates the orders and adds up what they cost. */
function priceOrders(orders: BuildOrder[]) {
  if (orders.length === 0) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'No orders provided');
  }

  const requestedKeys = [...new Set(orders.map((order) => order.spacecraftKey))];
  const defs = requestedKeys.map(getSpacecraft).filter((definition) => definition !== undefined);

  if (defs.length !== requestedKeys.length) {
    const foundKeys = new Set(defs.map((d) => d.key));
    const missing = requestedKeys.find((k) => !foundKeys.has(k));
    throw new AppError(ErrorCode.NOT_FOUND, `Spacecraft definition '${missing}' not found`);
  }

  for (const order of orders) {
    if (!Number.isInteger(order.amount) || order.amount <= 0) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Amount must be a positive integer');
    }
  }

  const defByKey = new Map(defs.map((d) => [d.key, d]));
  const lines = orders.map((order) => ({
    order,
    def: required(defByKey.get(order.spacecraftKey), 'defByKey.get(order.spacecraftKey)'),
  }));
  const totalCosts = new Map<ResourceKey, number>();
  for (const { order, def } of lines) {
    for (const cost of def.costs) {
      totalCosts.set(
        cost.resourceKey,
        (totalCosts.get(cost.resourceKey) ?? 0) + cost.amount * order.amount
      );
    }
  }
  return { defs, lines, totalCosts };
}

/**
 * Each production slot builds one order at a time, its ships one after another. A new order goes
 * to the slot that is free first. `busy` holds when each slot's current orders end.
 */
export function planBuildSlots<T extends { order: BuildOrder; def: { buildTime: number } }>(
  nowMs: number,
  slots: number,
  busy: { slot: number; endsAt: Date | null }[],
  lines: T[],
  buildTimeFactor: number
) {
  const slotEnds = Array.from({ length: slots }, () => nowMs);
  for (const { slot, endsAt } of busy) {
    if (slot < slots && endsAt) slotEnds[slot] = Math.max(nowMs, endsAt.getTime());
  }
  return lines.map((line) => {
    const start = Math.min(...slotEnds);
    const slot = slotEnds.indexOf(start);
    const stepMs = Math.ceil(line.def.buildTime * buildTimeFactor) * 1000;
    slotEnds[slot] = start + stepMs * line.order.amount;
    return {
      ...line,
      slot,
      stepMs,
      nextAt: new Date(start + stepMs),
      endsAt: new Date(start + stepMs * line.order.amount),
    };
  });
}

/** Crew of docked, travelling and queued ships against the capacity of the Dock and the Hangar. */
async function loadCrew(
  db: QueryDb,
  stationId: string,
  unlocks: Awaited<ReturnType<typeof loadUnlockState>>
) {
  const [fleet, queued] = await Promise.all([
    listSpacecraftAmounts(db, stationId),
    listBuildOrderAmounts(db, stationId),
  ]);
  const places = (building: CrewBuilding): CrewPlaces => ({
    capacity: calculateCrewCapacity(
      building,
      unlocks.buildings[building] ?? 0,
      unlocks.modifiers.crew
    ),
    used: calculateCrewUsage(building, [...fleet, ...queued]),
  });
  return { queued, dock: places('dock'), hangar: places('hangar') };
}

/** Each building is checked apart: a full Dock never blocks a warship, nor a full Hangar a miner. */
function assertCrewRoom(crew: Record<CrewBuilding, CrewPlaces>, ships: readonly BuildOrder[]) {
  for (const building of ['dock', 'hangar'] as const) {
    const needed = calculateCrewUsage(building, ships);
    const { used, capacity } = crew[building];
    if (needed > 0 && used + needed > capacity) {
      throw new AppError(
        ErrorCode.VALIDATION_ERROR,
        `Not enough room in the ${getBuilding(building).name}: ${used}/${capacity} crew places occupied, ${needed} needed`,
        { reason: `${building}_full` }
      );
    }
  }
}

/**
 * How many of the ships may leave: the crew away plus the starting crew must fit into their Dock or
 * Hangar, so ships beyond a damaged building's capacity stay grounded. `away` of them fly already,
 * for a group that just landed and goes on. Call under the station lock.
 */
export async function shipsWithRoomInFlight(
  tx: Tx,
  stationId: string,
  ship: { spacecraftKey: string; amount: number },
  away = 0
): Promise<number> {
  const { crew, crewBuilding } = requireSpacecraft(ship.spacecraftKey);
  const room =
    (await crewRoomInFlight(tx, stationId, crewBuilding)) +
    calculateCrewUsage(crewBuilding, [{ ...ship, amount: away }]);
  return Math.max(0, Math.min(ship.amount, Math.floor(room / crew)));
}

async function crewRoomInFlight(tx: Tx, stationId: string, building: CrewBuilding) {
  const [unlocks, fleet] = await Promise.all([
    loadUnlockState(tx, stationId),
    listStationSpacecrafts(tx, stationId),
  ]);
  // Every locked ship is away: in flight or stationed at another station.
  const away = fleet.map((row) => ({ spacecraftKey: row.spacecraftKey, amount: row.lockedAmount }));
  return (
    calculateCrewCapacity(building, unlocks.buildings[building] ?? 0, unlocks.modifiers.crew) -
    calculateCrewUsage(building, away)
  );
}

/** Refuses a start the Dock or Hangar has no room for; call it before the ships are reserved. */
export async function assertRoomInFlight(
  tx: Tx,
  stationId: string,
  ships: readonly { spacecraftKey: string; amount: number }[]
): Promise<void> {
  for (const building of ['dock', 'hangar'] as const) {
    const needed = calculateCrewUsage(building, ships);
    if (needed === 0) continue;
    const room = Math.max(0, await crewRoomInFlight(tx, stationId, building));
    if (needed > room) {
      throw new AppError(
        ErrorCode.VALIDATION_ERROR,
        `Ships are grounded: the ${getBuilding(building).name} has room for ${room} more crew in flight, ${needed} needed`,
        { reason: 'grounded' }
      );
    }
  }
}

/** Docks gifted ships under the same crew rule as built ones; the caller holds the station lock. */
export const addRewardSpacecraft = async (
  tx: Tx,
  stationId: string,
  spacecraftKey: string,
  amount: number,
  context: GameExecutionContext
): Promise<void> => {
  const crew = await loadCrew(tx, stationId, await loadUnlockState(tx, stationId));
  assertCrewRoom(crew, [{ spacecraftKey, amount }]);
  await addDockedSpacecraft(tx, {
    id: context.nextId('station-spacecraft'),
    stationId,
    spacecraftKey,
    amount,
    createdAt: context.now,
    updatedAt: context.now,
  });
};

export const buildSpacecrafts = async (
  stationId: string,
  userId: string,
  orders: BuildOrder[],
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<void> => {
  const db = getDb();
  const { defs, lines, totalCosts } = priceOrders(orders);

  const resources = await db.transaction(async (tx) => {
    const station = await findOwnedStationForUpdate(tx, stationId, userId);
    if (!station) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');

    const unlocks = await loadUnlockState(tx, stationId);
    const shipyardLevel = unlocks.buildings.shipyard ?? 0;
    for (const def of defs) {
      const blockers = requirementBlockers(def.requirements, unlocks.research, unlocks.buildings);
      if (blockers.length > 0) {
        throw new AppError(
          ErrorCode.VALIDATION_ERROR,
          `${def.name}: ${describeBlockers(blockers)}`
        );
      }
    }

    const crew = await loadCrew(tx, stationId, unlocks);
    if (crew.queued.length + orders.length > QUEUE_LIMIT) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, `Queue is full (${QUEUE_LIMIT} orders)`);
    }
    assertCrewRoom(crew, orders);

    const short = await payStationCosts(tx, stationId, Object.fromEntries(totalCosts));
    if (short) {
      throw new AppError(
        ErrorCode.VALIDATION_ERROR,
        `Insufficient ${short.resourceKey}: need ${totalCosts.get(short.resourceKey)}, have ${short.have}`
      );
    }

    const buildTimeMultiplier = shipBuildFactor(shipyardLevel, unlocks.modifiers.shipBuildBonus);
    const orderEndsAt = planBuildSlots(
      context.now.getTime(),
      unlocks.modifiers.shipSlots,
      await listBuildSlotEnds(tx, stationId),
      lines,
      buildTimeMultiplier
    );

    for (const { order, def, slot, stepMs, nextAt, endsAt } of orderEndsAt) {
      await insertBuildOrder(tx, {
        id: context.nextId('spacecraft-build-order'),
        stationId,
        spacecraftKey: def.key,
        amount: order.amount,
        orderedAmount: order.amount,
        unitCost: def.costs,
        slot,
        stepMs,
        nextAt,
        endsAt,
        createdAt: context.now,
      });

      // Ensure stationSpacecrafts row exists (amount=0 if brand new)
      await insertStationSpacecraftIfMissing(tx, {
        id: context.nextId('station-spacecraft'),
        stationId,
        spacecraftKey: def.key,
        amount: 0,
        lockedAmount: 0,
        createdAt: context.now,
        updatedAt: context.now,
      });
    }

    return listStationResources(tx, stationId);
  });

  publishUserEvent(userId, 'resources_updated', {
    stationId,
    resources: Object.fromEntries(resources.map((row) => [row.resourceKey, row.amount])),
  });
};

/**
 * Cancels one build order; finished ships stay and the rest is refunded in full, as far as storage
 * allows. Later orders in its slot move up by the time it no longer takes: all of it while it
 * waited, the rest of it while it ran.
 */
export const cancelBuildOrder = async (
  stationId: string,
  userId: string,
  orderId: string,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<void> => {
  const resources = await getDb().transaction(async (tx) => {
    const station = await findOwnedStationForUpdate(tx, stationId, userId);
    if (!station) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
    const stationOrders = await listBuildOrders(tx, stationId);
    const slot = stationOrders.find((order) => order.id === orderId)?.slot;
    const orders = stationOrders
      .filter((order) => order.slot === slot)
      .sort((a, b) => a.endsAt.getTime() - b.endsAt.getTime());
    const index = orders.findIndex((order) => order.id === orderId);
    const order = orders[index];
    if (!order) throw new AppError(ErrorCode.NOT_FOUND, 'Build order not found');
    // The amount as deleted, so a ship a concurrent tick just finished is not refunded too.
    const unbuilt = await deleteBuildOrderBefore(tx, order.id, context.now);
    if (unbuilt === undefined) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Build order is already completing');
    }

    const startedAt = Math.max(
      orders[index - 1]?.endsAt.getTime() ?? 0,
      order.createdAt.getTime(),
      context.now.getTime()
    );
    const saved = order.endsAt.getTime() - startedAt;
    for (const later of orders.slice(index + 1)) {
      await updateBuildOrderTimes(
        tx,
        later.id,
        new Date(later.nextAt.getTime() - saved),
        new Date(later.endsAt.getTime() - saved)
      );
    }

    const refund: ResourceMap = {};
    for (const cost of order.unitCost) {
      refund[cost.resourceKey] = (refund[cost.resourceKey] ?? 0) + cost.amount * unbuilt;
    }
    await creditStationResources(tx, stationId, refund);
    return listStationResources(tx, stationId);
  });
  publishUserEvent(userId, 'resources_updated', {
    stationId,
    resources: Object.fromEntries(resources.map((row) => [row.resourceKey, row.amount])),
  });
};

/**
 * Arrivals, combat and build completion look up every ship type they touch. A type removed from
 * the config while ships of it exist would make that work fail on every retry, so the API refuses
 * to start until a migration has moved those rows to a known type.
 */
export async function assertKnownSpacecraftKeys(): Promise<void> {
  const unknown = (await listUsedSpacecraftKeys(getDb())).filter((key) => !getSpacecraft(key));
  if (unknown.length > 0) {
    throw new Error(`Spacecraft types missing from the game config: ${unknown.join(', ')}`);
  }
}
