import { AppError, ErrorCode, required, type Garrison } from '@orions-frontier/shared';
import { requireSpacecraft, warpCost } from '@orions-frontier/game-config';
import { getDb, type QueryDb, type Tx } from '../../lib/db/index.js';
import { publishUserEvent } from '../../lib/realtime.js';
import { calcArrivesAt, calcDistance } from '../../lib/travel.js';
import {
  resolveGameExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';
import type { CounterChange } from '../achievements/index.js';
import { insertTrip, type TripRow } from '../fleet/index.js';
import { areAllied } from '../alliance/index.js';
import { turnFleetBack } from './turn-back.js';
import { applyTravelSpeed, getStationResearchModifiers } from '../research/index.js';
import {
  findActiveStation,
  findOwnedStationForUpdate,
  findStation,
  listStationSpacecraftIdsByKeys,
  releaseSpacecraft,
  payRequestedWarp,
  removeLockedSpacecraft,
} from '../station/index.js';
import { parseAttackFleet, reserveFleet } from './fleet-selection.js';
import {
  deleteGarrison,
  findGarrison,
  findGarrisonByTripForUpdate,
  findGarrisonForUpdate,
  insertGarrison,
  listGarrisonsOfUser,
  listOrphanedGarrisonIds,
  listStationedGarrisonsForUpdate,
  updateGarrison,
  type GarrisonRow,
} from './repositories/garrisons.js';

const slowestKey = (fleet: Record<string, number>) =>
  required(
    Object.entries(fleet)
      .filter(([, amount]) => amount > 0)
      .map(([key]) => key)
      .sort(
        (a, b) => requireSpacecraft(a).speed - requireSpacecraft(b).speed || a.localeCompare(b)
      )[0],
    'garrison fleet'
  );

/** A fleet may defend the owner's other stations and those of alliance members. */
const maySupport = async (db: QueryDb, ownerUserId: string, hostUserId: string) =>
  ownerUserId === hostUserId || (await areAllied(db, ownerUserId, hostUserId));

/** Garrisons the user sent and those defending the user's stations. */
export async function listGarrisons(userId: string): Promise<Garrison[]> {
  const rows = await listGarrisonsOfUser(getDb(), userId);
  return rows.map(({ garrison: g, departedAt, arrivesAt, ...names }) => ({
    id: g.id,
    ownerUserId: g.ownerUserId,
    homeStationId: g.homeStationId,
    hostStationId: g.hostStationId,
    fleet: g.fleet,
    status: g.status,
    departedAt: g.status === 'stationed' ? null : (departedAt?.toISOString() ?? null),
    arrivesAt: g.status === 'stationed' ? null : (arrivesAt?.toISOString() ?? null),
    ...names,
  }));
}

// known-limit: holding a garrison costs nothing, only a warped departure costs Hydrogenium; charge
// per hour stationed if garrisons prove too cheap.
/** Sends fighters and bombers to defend another own or an ally's station until recalled. */
export async function startSupport(params: {
  userId: string;
  stationId: string;
  targetStationId: string;
  fleet: Record<string, number>;
  /** Warps the way out only: the stay is open-ended, so the recall flies at normal speed. */
  warp?: boolean;
  context?: GameExecutionContext;
}): Promise<Garrison[]> {
  const warp = params.warp ?? false;
  const { groups, slowestKey: slowest, totalAmount, crew } = parseAttackFleet(params.fleet);
  const context = resolveGameExecutionContext(params.context);
  await getDb().transaction(async (tx) => {
    const home = await findOwnedStationForUpdate(tx, params.stationId, params.userId);
    if (!home) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
    const host = await findActiveStation(tx, params.targetStationId);
    if (!host || host.id === home.id || !(await maySupport(tx, params.userId, host.userId))) {
      throw new AppError(
        ErrorCode.VALIDATION_ERROR,
        "Support only goes to another station of yours or an ally's"
      );
    }
    const rowIdByKey = await reserveFleet(tx, home.id, groups);
    const departedAt = context.now;
    const distance = calcDistance(home, host);
    if (warp) await payRequestedWarp(tx, home.id, warpCost(distance, crew, 1));
    const arrivesAt = await applyTravelSpeed(
      tx,
      home.id,
      calcArrivesAt(departedAt, distance, requireSpacecraft(slowest).speed),
      departedAt,
      warp
    );
    const tripId = await insertTrip(tx, {
      id: context.nextId('trip'),
      stationSpacecraftId: required(rowIdByKey.get(slowest), 'slowest group'),
      groupSize: totalAmount,
      fromType: 'station',
      fromId: home.id,
      fromX: home.x,
      fromY: home.y,
      toType: 'station',
      toId: host.id,
      toX: host.x,
      toY: host.y,
      departedAt,
      arrivesAt,
      purpose: 'support',
      warp,
      cargoManifest: null,
      createdAt: departedAt,
    });
    await insertGarrison(tx, {
      ownerUserId: params.userId,
      homeStationId: home.id,
      hostStationId: host.id,
      fleet: Object.fromEntries(groups),
      status: 'outbound',
      tripId,
      createdAt: departedAt,
    });
  });
  return listGarrisons(params.userId);
}

/** Starts the flight home from the host station; the ships stay locked until they land. */
async function sendHome(
  tx: Tx,
  garrison: GarrisonRow,
  departedAt: Date,
  context: GameExecutionContext
) {
  const [home, host] = await Promise.all([
    findStation(tx, garrison.homeStationId),
    findStation(tx, garrison.hostStationId),
  ]);
  if (!home || !host) throw new Error('Garrison station no longer exists');
  const key = slowestKey(garrison.fleet);
  const [row] = await listStationSpacecraftIdsByKeys(tx, home.id, [key]);
  const arrivesAt = await applyTravelSpeed(
    tx,
    home.id,
    calcArrivesAt(departedAt, calcDistance(host, home), requireSpacecraft(key).speed),
    departedAt
  );
  const tripId = await insertTrip(tx, {
    id: context.nextId('trip'),
    stationSpacecraftId: required(row, 'home fleet row').id,
    groupSize: Object.values(garrison.fleet).reduce((sum, amount) => sum + amount, 0),
    fromType: 'station',
    fromId: host.id,
    fromX: host.x,
    fromY: host.y,
    toType: 'station',
    toId: home.id,
    toX: home.x,
    toY: home.y,
    departedAt,
    arrivesAt,
    purpose: 'support_return',
    cargoManifest: null,
    createdAt: departedAt,
  });
  await updateGarrison(tx, garrison.id, { status: 'returning', tripId });
}

/** The owner calls a fleet home at any time: from its post, or on its way there. */
export async function recallGarrison(
  userId: string,
  garrisonId: string,
  context?: GameExecutionContext
): Promise<Garrison[]> {
  const ctx = resolveGameExecutionContext(context);
  const hostStationId = await getDb().transaction(async (tx) => {
    const found = await findGarrison(tx, garrisonId);
    if (found?.ownerUserId !== userId) {
      throw new AppError(ErrorCode.NOT_FOUND, 'Garrison not found');
    }
    if (found.status === 'outbound') {
      const tripId = await turnFleetBack(
        tx,
        {
          tripId: required(found.tripId, 'outbound trip'),
          homeStationId: found.homeStationId,
          purpose: 'support_return',
        },
        ctx
      );
      if (!tripId) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'The fleet is just arriving');
      }
      await updateGarrison(tx, found.id, { status: 'returning', tripId });
      return found.hostStationId;
    }
    const garrison = await findGarrisonForUpdate(tx, garrisonId);
    if (garrison?.status !== 'stationed') {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'The fleet is already on its way home');
    }
    await sendHome(tx, garrison, ctx.now, ctx);
    return garrison.hostStationId;
  });
  const host = await findStation(getDb(), hostStationId);
  for (const recipient of new Set([userId, host?.userId ?? userId])) {
    publishUserEvent(recipient, 'fleet_recalled', {});
  }
  return listGarrisons(userId);
}

/**
 * Sends home the garrisons whose host station was destroyed or whose owner left or was removed
 * from the host's alliance. Run every tick; the checks under the row lock make a rerun a no-op.
 */
export async function returnOrphanedGarrisons(context: GameExecutionContext): Promise<number> {
  const db = getDb();
  let sent = 0;
  for (const { id } of await listOrphanedGarrisonIds(db)) {
    await db.transaction(async (tx) => {
      const garrison = await findGarrisonForUpdate(tx, id);
      if (garrison?.status !== 'stationed') return;
      const host = await findStation(tx, garrison.hostStationId);
      if (host && !host.destroyedAt && (await maySupport(tx, garrison.ownerUserId, host.userId))) {
        return;
      }
      await sendHome(tx, garrison, context.now, context);
      sent += 1;
    });
  }
  return sent;
}

/**
 * Outbound: stations the fleet, or turns it home without a fight when the host is gone or no longer
 * friendly. Return: releases the ships at home and ends the garrison. Returns what it adds to the
 * owner's achievements; defending an own station is no help to an ally.
 */
export async function handleSupportArrival(
  tx: Tx,
  trip: TripRow,
  context: GameExecutionContext
): Promise<CounterChange[]> {
  const garrison = await findGarrisonByTripForUpdate(tx, trip.id);
  if (!garrison) return [];
  if (trip.purpose === 'support') {
    const host = await findStation(tx, garrison.hostStationId);
    const welcome =
      host !== undefined &&
      !host.destroyedAt &&
      (await maySupport(tx, garrison.ownerUserId, host.userId));
    if (!welcome) {
      await sendHome(tx, garrison, trip.arrivesAt, context);
      return [];
    }
    await updateGarrison(tx, garrison.id, { status: 'stationed', tripId: null });
    if (host.userId === garrison.ownerUserId) return [];
    return [{ userId: garrison.ownerUserId, key: 'allies_defended', amount: 1 }];
  }
  const keys = Object.keys(garrison.fleet);
  for (const row of await listStationSpacecraftIdsByKeys(tx, garrison.homeStationId, keys)) {
    const amount = garrison.fleet[row.spacecraftKey] ?? 0;
    if (amount > 0) await releaseSpacecraft(tx, row.id, amount);
  }
  await deleteGarrison(tx, garrison.id);
  return [];
}

/**
 * The garrisons at a station as extra defending fleets, each with its owner's ship research,
 * and how to book the battle's losses on them (home fleet rows and garrison).
 */
export async function loadGarrisonDefense(tx: Tx, station: { id: string; userId: string }) {
  const garrisons: { garrison: GarrisonRow; shipDefense: number }[] = [];
  for (const garrison of await listStationedGarrisonsForUpdate(tx, station.id)) {
    // Not yet sent home after a leave or kick: the fleet stays out of the fight.
    if (!(await maySupport(tx, garrison.ownerUserId, station.userId))) continue;
    const research = await getStationResearchModifiers(tx, garrison.homeStationId);
    garrisons.push({ garrison, shipDefense: research.shipDefense });
  }
  const fleets = garrisons.flatMap(({ garrison, shipDefense }) =>
    Object.entries(garrison.fleet)
      .filter(([, amount]) => amount > 0)
      .map(([spacecraftKey, amount]) => ({
        id: `garrison:${garrison.id}:${spacecraftKey}`,
        spacecraftKey,
        amount,
        lockedAmount: 0,
        shipDefense,
      }))
  );

  /** Books the losses of the garrison fleets; ids that are not garrison fleets are skipped. */
  async function applyLosses(losses: Map<string, number>) {
    for (const { garrison } of garrisons) {
      const fleet = { ...garrison.fleet };
      const homeRows = await listStationSpacecraftIdsByKeys(
        tx,
        garrison.homeStationId,
        Object.keys(fleet)
      );
      for (const row of homeRows) {
        const lost = losses.get(`garrison:${garrison.id}:${row.spacecraftKey}`) ?? 0;
        if (lost === 0) continue;
        fleet[row.spacecraftKey] = (fleet[row.spacecraftKey] ?? 0) - lost;
        await removeLockedSpacecraft(tx, row.id, lost);
      }
      const left: Record<string, number> = Object.fromEntries(
        Object.entries(fleet).filter(([, amount]) => amount > 0)
      );
      if (Object.keys(left).length === 0) await deleteGarrison(tx, garrison.id);
      else await updateGarrison(tx, garrison.id, { fleet: left });
    }
  }

  return { fleets, applyLosses };
}
