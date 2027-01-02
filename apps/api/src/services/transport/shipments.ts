import { getSpacecraft, requireSpacecraft, warpCost } from '@orions-frontier/game-config';
import {
  AppError,
  ErrorCode,
  entriesOf,
  resourceKeys,
  isOneOf,
  type ResourceKey,
  type ResourceMap,
  type TransportRoute,
  type TransportShipment,
} from '@orions-frontier/shared';
import { getDb, type Tx } from '../../lib/db/index.js';
import { calcArrivesAt, calcDistance } from '../../lib/travel.js';
import {
  resolveGameExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';
import {
  completionEventId,
  discardedResources,
  type TransportDeliveredEvent,
} from '../../lib/completion-events.js';
import {
  deleteTransportRoute,
  findTransportRoute,
  findTransportRouteForUpdate,
  insertTransportRoute,
  insertTrip,
  listTransportRoutesByStations,
  listWaitingTransportRoutes,
  updateTransportRoute,
  updateTripCargo,
  type TransportRouteRow,
  type TripRow,
} from '../fleet/index.js';
import { applyTravelSpeed, getStationResearchModifiers } from '../research/index.js';
import {
  assertRoomInFlight,
  creditStationResources,
  findActiveStation,
  findOwnedStationForUpdate,
  findStation,
  findStationForUpdate,
  findStationSpacecraft,
  findStationSpacecraftByKey,
  listStationIdsByUser,
  listStationResources,
  payRequestedWarp,
  payStationCosts,
  releaseSpacecraftClamped,
  reserveSpacecraft,
  shipsWithRoomInFlight,
} from '../station/index.js';

// Transports
//
// Freighters carry resources between two stations of the same owner. The cargo leaves the origin
// on departure; what the target cannot store flies back and lands at home again. A route repeats
// the round trip with one resource until it is ended.

type Station = NonNullable<Awaited<ReturnType<typeof findStation>>>;

function fail(message: string): never {
  throw new AppError(ErrorCode.VALIDATION_ERROR, message);
}

const total = (cargo: ResourceMap) => entriesOf(cargo).reduce((sum, [, amount]) => sum + amount, 0);

/** Locks the origin, checks target and freighters and reserves them; the shared start of both. */
async function reserveFreighters(
  tx: Tx,
  params: {
    userId: string;
    stationId: string;
    targetStationId: string;
    spacecraftKey: string;
    amount: number;
  }
) {
  const home = await findOwnedStationForUpdate(tx, params.stationId, params.userId);
  if (!home) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
  if (params.targetStationId === home.id) fail('Choose another station as the target');
  const target = await findActiveStation(tx, params.targetStationId);
  if (target?.userId !== params.userId) {
    fail('Transports only go to your own stations');
  }
  if (getSpacecraft(params.spacecraftKey)?.role !== 'transport') {
    fail('Only freighters carry transports');
  }
  if (!Number.isInteger(params.amount) || params.amount < 1) fail('Send at least one freighter');
  await assertRoomInFlight(tx, home.id, [params]);
  const row = await findStationSpacecraftByKey(tx, home.id, params.spacecraftKey);
  if (!row || !(await reserveSpacecraft(tx, row.id, params.amount))) {
    fail('Not enough freighters ready at this station');
  }
  const { cargo } = await getStationResearchModifiers(tx, home.id);
  const capacity = Math.floor(
    params.amount * requireSpacecraft(params.spacecraftKey).cargo * cargo
  );
  return { home, target, rowId: row.id, capacity };
}

/** Inserts an outbound leg that left `home` at `departedAt`; returns its id and arrival. */
async function departTransport(
  tx: Tx,
  leg: {
    home: Station;
    target: Station;
    stationSpacecraftId: string;
    spacecraftKey: string;
    amount: number;
    cargo: ResourceMap | null;
    warp: boolean;
    routeId: string | null;
    departedAt: Date;
  },
  context: GameExecutionContext
) {
  const { home, target, departedAt } = leg;
  const arrivesAt = await applyTravelSpeed(
    tx,
    home.id,
    calcArrivesAt(
      departedAt,
      calcDistance(home, target),
      requireSpacecraft(leg.spacecraftKey).speed
    ),
    departedAt,
    leg.warp
  );
  const tripId = await insertTrip(tx, {
    id: context.nextId('trip'),
    stationSpacecraftId: leg.stationSpacecraftId,
    routeId: leg.routeId,
    groupSize: leg.amount,
    fromType: 'station',
    fromId: home.id,
    fromX: home.x,
    fromY: home.y,
    toType: 'station',
    toId: target.id,
    toX: target.x,
    toY: target.y,
    departedAt,
    arrivesAt,
    purpose: 'transport',
    warp: leg.warp,
    cargoManifest: leg.cargo,
    createdAt: departedAt,
  });
  return { tripId, arrivesAt };
}

/** What a route leg loads: the stock above the kept amount, up to the freighters' hold. */
async function routeLoad(
  tx: Tx,
  stationId: string,
  resourceKey: ResourceKey,
  keepAmount: number,
  capacity: number
): Promise<ResourceMap | null> {
  const rows = await listStationResources(tx, stationId);
  const stock = rows.find((row) => row.resourceKey === resourceKey)?.amount ?? 0;
  const load = Math.min(capacity, stock - keepAmount);
  if (load <= 0) return null;
  const cargo = { [resourceKey]: load };
  // The station row is locked, so the stock just read is still there.
  if (await payStationCosts(tx, stationId, cargo)) return null;
  return cargo;
}

/** Sends freighters with cargo from one of the user's stations to another. */
export async function startTransport(params: {
  userId: string;
  stationId: string;
  targetStationId: string;
  spacecraftKey: string;
  amount: number;
  cargo: ResourceMap;
  /** Pays both legs up front: the way back is fixed. */
  warp?: boolean;
  context?: GameExecutionContext;
}): Promise<TransportShipment> {
  const context = resolveGameExecutionContext(params.context);
  const warp = params.warp ?? false;
  const cargo: ResourceMap = {};
  for (const [key, amount] of Object.entries(params.cargo)) {
    if (!isOneOf(resourceKeys, key)) fail(`Unknown resource '${key}'`);
    if (!Number.isInteger(amount) || amount < 0) fail('Cargo amounts must be whole numbers');
    if (amount > 0) cargo[key] = amount;
  }
  if (total(cargo) === 0) fail('Load some cargo first');

  return getDb().transaction(async (tx) => {
    const { home, target, rowId, capacity } = await reserveFreighters(tx, params);
    if (total(cargo) > capacity) fail(`The freighters hold only ${capacity}`);
    const short = await payStationCosts(tx, home.id, cargo);
    if (short) fail(`Not enough ${short.resourceKey}: have ${short.have}`);
    if (warp) {
      const crew = requireSpacecraft(params.spacecraftKey).crew * params.amount;
      await payRequestedWarp(tx, home.id, warpCost(calcDistance(home, target), crew, 2));
    }
    const { tripId, arrivesAt } = await departTransport(
      tx,
      {
        home,
        target,
        stationSpacecraftId: rowId,
        spacecraftKey: params.spacecraftKey,
        amount: params.amount,
        cargo,
        warp,
        routeId: null,
        departedAt: context.now,
      },
      context
    );
    return { tripId, arrivesAt: arrivesAt.toISOString() };
  });
}

const toRoute = (row: TransportRouteRow): TransportRoute => ({
  id: row.id,
  fromStationId: row.fromStationId,
  toStationId: row.toStationId,
  spacecraftKey: row.spacecraftKey,
  amount: row.amount,
  resourceKey: row.resourceKey,
  keepAmount: row.keepAmount,
  waiting: row.waiting,
});

/** The standing routes that start at the user's stations. */
export async function listTransportRoutes(userId: string): Promise<TransportRoute[]> {
  const db = getDb();
  const stationIds = (await listStationIdsByUser(db, userId)).map((station) => station.id);
  return (await listTransportRoutesByStations(db, stationIds)).map(toRoute);
}

/** Assigns freighters to shuttle one resource between two own stations; the first leg leaves now. */
export async function createTransportRoute(params: {
  userId: string;
  stationId: string;
  targetStationId: string;
  spacecraftKey: string;
  amount: number;
  resourceKey: ResourceKey;
  keepAmount: number;
  context?: GameExecutionContext;
}): Promise<TransportRoute[]> {
  const context = resolveGameExecutionContext(params.context);
  if (!isOneOf(resourceKeys, params.resourceKey)) fail('Unknown resource');
  if (!Number.isInteger(params.keepAmount) || params.keepAmount < 0) {
    fail('The kept amount must be a whole number');
  }
  await getDb().transaction(async (tx) => {
    const { home, target, rowId, capacity } = await reserveFreighters(tx, params);
    const routeId = await insertTransportRoute(tx, {
      id: context.nextId('transport-route'),
      fromStationId: home.id,
      toStationId: target.id,
      spacecraftKey: params.spacecraftKey,
      amount: params.amount,
      resourceKey: params.resourceKey,
      keepAmount: params.keepAmount,
      createdAt: context.now,
    });
    await departTransport(
      tx,
      {
        home,
        target,
        stationSpacecraftId: rowId,
        spacecraftKey: params.spacecraftKey,
        amount: params.amount,
        cargo: await routeLoad(tx, home.id, params.resourceKey, params.keepAmount, capacity),
        warp: false,
        routeId,
        departedAt: context.now,
      },
      context
    );
  });
  return listTransportRoutes(params.userId);
}

/** Ends a route; its freighters finish the current round trip and stay home. */
export async function deleteUserTransportRoute(
  userId: string,
  routeId: string
): Promise<TransportRoute[]> {
  await getDb().transaction(async (tx) => {
    const route = await findTransportRoute(tx, routeId);
    // Station before route, like the return leg that continues it.
    const home = route && (await findOwnedStationForUpdate(tx, route.fromStationId, userId));
    if (!home || !(await findTransportRouteForUpdate(tx, routeId))) {
      throw new AppError(ErrorCode.NOT_FOUND, 'Route not found');
    }
    await deleteTransportRoute(tx, routeId);
  });
  return listTransportRoutes(userId);
}

// known-limit: transports cannot be intercepted; add combat targeting once raids on supply lines
// are a wanted mechanic.
/** Unloads at the target; the rest and the ships fly home. A lost target sends everything back. */
export async function handleTransportArrival(
  tx: Tx,
  trip: TripRow,
  context: GameExecutionContext
): Promise<TransportDeliveredEvent[]> {
  const target = await findStationForUpdate(tx, trip.toId);
  const home = await findStation(tx, trip.fromId);
  const fleetRow = await findStationSpacecraft(tx, trip.stationSpacecraftId);
  if (!home || !fleetRow) return [];
  const cargo = trip.cargoManifest ?? {};
  const delivers = target !== undefined && !target.destroyedAt && target.userId === home.userId;
  const delivered =
    delivers && total(cargo) > 0 ? await creditStationResources(tx, trip.toId, cargo) : {};
  const returned = discardedResources(cargo, delivered);
  await updateTripCargo(tx, trip.id, delivered);

  const departedAt = trip.arrivesAt;
  const from = { x: trip.toX, y: trip.toY };
  const arrivesAt = await applyTravelSpeed(
    tx,
    home.id,
    calcArrivesAt(
      departedAt,
      calcDistance(from, home),
      requireSpacecraft(fleetRow.spacecraftKey).speed
    ),
    departedAt,
    // A warped departure paid for the way back too.
    trip.warp
  );
  await insertTrip(tx, {
    id: context.nextId('trip'),
    stationSpacecraftId: trip.stationSpacecraftId,
    routeId: trip.routeId,
    groupSize: trip.groupSize,
    fromType: 'station',
    fromId: trip.toId,
    fromX: from.x,
    fromY: from.y,
    toType: 'station',
    toId: home.id,
    toX: home.x,
    toY: home.y,
    departedAt,
    arrivesAt,
    purpose: 'transport_return',
    warp: trip.warp,
    cargoManifest: total(returned) > 0 ? returned : null,
    createdAt: departedAt,
  });

  if (total(delivered) === 0 && total(returned) === 0) return [];
  return [
    {
      type: 'transport_delivered',
      eventId: completionEventId('transport_delivered', trip.id),
      occurredAt: trip.arrivesAt,
      userId: home.userId,
      stationId: trip.toId,
      tripId: trip.id,
      fromStationId: home.id,
      spacecraftKey: fleetRow.spacecraftKey,
      amount: trip.groupSize,
      delivered,
      returned,
    },
  ];
}

// known-limit: cargo that returns to a full home storage is lost; lift if players ship into
// stations that fill up while the freighters are away.
/** Lands the rest at home; a live route sends the freighters straight out again. */
export async function handleTransportReturnArrival(
  tx: Tx,
  trip: TripRow,
  context: GameExecutionContext
): Promise<void> {
  const home = await findStationForUpdate(tx, trip.toId);
  if (trip.cargoManifest && home && !home.destroyedAt) {
    const credited = await creditStationResources(tx, trip.toId, { ...trip.cargoManifest });
    await updateTripCargo(tx, trip.id, credited, discardedResources(trip.cargoManifest, credited));
  }
  const route = trip.routeId ? await findTransportRouteForUpdate(tx, trip.routeId) : undefined;
  const target = route ? await findActiveStation(tx, route.toStationId) : undefined;
  if (route && home && !home.destroyedAt && target?.userId === home.userId) {
    const ships = { spacecraftKey: route.spacecraftKey, amount: trip.groupSize };
    const room = await shipsWithRoomInFlight(tx, home.id, ships, trip.groupSize);
    if (room === trip.groupSize) {
      const leg = { home, target, stationSpacecraftId: trip.stationSpacecraftId };
      await flyRoute(tx, route, { ...leg, amount: trip.groupSize }, trip.arrivesAt, context);
      return;
    }
    // A damaged Dock grounds them: they wait docked and the route goes on once they fit again.
    await updateTransportRoute(tx, route.id, { waiting: true, amount: trip.groupSize });
  } else if (route) {
    await deleteTransportRoute(tx, route.id);
  }
  await releaseSpacecraftClamped(tx, trip.stationSpacecraftId, trip.groupSize);
}

/** The next outbound leg of a route, for freighters reserved at its origin. */
async function flyRoute(
  tx: Tx,
  route: TransportRouteRow,
  leg: { home: Station; target: Station; stationSpacecraftId: string; amount: number },
  departedAt: Date,
  context: GameExecutionContext
) {
  const { cargo } = await getStationResearchModifiers(tx, leg.home.id);
  const capacity = Math.floor(leg.amount * requireSpacecraft(route.spacecraftKey).cargo * cargo);
  // An empty hold still flies the loop: the next departure loads what came in meanwhile.
  await departTransport(
    tx,
    {
      ...leg,
      spacecraftKey: route.spacecraftKey,
      cargo: await routeLoad(tx, leg.home.id, route.resourceKey, route.keepAmount, capacity),
      warp: false,
      routeId: route.id,
      departedAt,
    },
    context
  );
}

/**
 * Starts grounded routes again once all their freighters fit in flight. Freighters lost or sent
 * elsewhere meanwhile have left the route; without any it ends. A rerun is a no-op.
 */
export async function resumeWaitingRoutes(context: GameExecutionContext): Promise<void> {
  const db = getDb();
  for (const { id, fromStationId } of await listWaitingTransportRoutes(db)) {
    await db.transaction(async (tx) => {
      const home = await findStationForUpdate(tx, fromStationId);
      const route = await findTransportRouteForUpdate(tx, id);
      if (!route?.waiting || !home || home.destroyedAt) return;
      const target = await findActiveStation(tx, route.toStationId);
      const row = await findStationSpacecraftByKey(tx, home.id, route.spacecraftKey);
      const amount = Math.min(route.amount, row ? row.amount - row.lockedAmount : 0);
      if (!row || amount <= 0 || target?.userId !== home.userId) {
        await deleteTransportRoute(tx, id);
        return;
      }
      const ships = { spacecraftKey: route.spacecraftKey, amount };
      if ((await shipsWithRoomInFlight(tx, home.id, ships)) < amount) return;
      if (!(await reserveSpacecraft(tx, row.id, amount))) return;
      await updateTransportRoute(tx, id, { waiting: false, amount });
      const leg = { home, target, stationSpacecraftId: row.id, amount };
      await flyRoute(tx, route, leg, context.now, context);
    });
  }
}
