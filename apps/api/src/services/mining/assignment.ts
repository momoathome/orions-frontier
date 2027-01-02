import { getDb, type Tx } from '../../lib/db/index.js';
import {
  addAssignmentRecallRequest,
  deleteAsteroidAssignment,
  deleteMinedOutAsteroid,
  deleteStationAssignments,
  getUserRevealedAsteroidIds,
  isAsteroidScanned,
  findAsteroidForUpdate,
  findVisibleAsteroid,
  hasAsteroidAssignments,
  insertAsteroidAssignment,
  listAsteroidAssignmentsByStations,
  listStationAssignmentsWithAsteroid,
  sumAsteroidRemainingAmount,
} from '../map/index.js';
import {
  cancelTrip,
  insertTrip,
  listTravelingTripsBySpacecraftForUpdate,
  type TripRow,
} from '../fleet/index.js';
import {
  assertRoomInFlight,
  creditStationResources,
  findStationSpacecraftByKey,
  listStationSpacecraftsByStations,
  releaseSpacecraftClamped,
  reserveSpacecraft,
  findOwnedStation,
  findOwnedStationForUpdate,
  getUserScannerCoverages,
  payRequestedWarp,
} from '../station/index.js';
import {
  AppError,
  entriesOf,
  ErrorCode,
  type ResourceMap,
  type StationMiningAssignment,
} from '@orions-frontier/shared';
import { calcArrivesAt, calcDistance } from '../../lib/travel.js';
import {
  canMineAsteroid,
  getSpacecraft,
  requireSpacecraft,
  warpCost,
} from '@orions-frontier/game-config';
import { applyTravelSpeed, getStationResearchModifiers } from '../research/index.js';
import {
  createRealtimeExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';
import { utcDay } from '../../lib/utc-day.js';

// Assignment Service
//
// Manages the full lifecycle of asteroid mining assignments:
//   createAsteroidAssignment   — assign spacecraft to an asteroid (lock ships)
//   requestAsteroidAssignmentRecall — stop selected ships at their next station arrival
//   endStationMining           — bring every group home at once, for a station that moves
//   endGroupMining             — end the job of one group whose trip was cancelled
//   getStationMiningAssignments — list all assignments for a station

export interface CreateAssignmentParams {
  userId: string;
  asteroidId: string;
  stationId: string;
  spacecraftKey: string;
  assignedAmount: number;
  /** Warp every leg while Hydrogenium lasts; the first round trip is paid now or refused. */
  warp?: boolean;
}

export const createAsteroidAssignment = async (
  params: CreateAssignmentParams,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<{ id: string }> => {
  const db = getDb();
  const { userId, asteroidId, stationId, spacecraftKey, assignedAmount } = params;
  if (!Number.isInteger(assignedAmount) || assignedAmount < 1) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'assignedAmount must be a positive integer');
  }

  // Unscanned asteroids may be mined blind; the scanner only limits what the player knows.
  const station = await findOwnedStation(db, stationId, userId);
  if (!station) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
  // Research reveals veins; an asteroid without visible ore left does not exist for this player.
  const { visibleResources } = await getStationResearchModifiers(db, stationId);
  const asteroid = await findVisibleAsteroid(db, asteroidId, visibleResources);
  if (!asteroid) throw new AppError(ErrorCode.NOT_FOUND, 'Asteroid not found');

  const scraft = getSpacecraft(spacecraftKey);
  if (!scraft) throw new AppError(ErrorCode.VALIDATION_ERROR, 'Spacecraft definition not found');
  if (scraft.cargo <= 0 || scraft.miningRate <= 0 || scraft.speed <= 0) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'Spacecraft cannot perform mining trips');
  }
  if (
    asteroid.kind !== 'asteroid' &&
    !isAsteroidScanned(
      await getUserScannerCoverages(userId, db),
      await getUserRevealedAsteroidIds(userId),
      asteroid
    )
  ) {
    throw new AppError(ErrorCode.NOT_FOUND, 'Asteroid not found');
  }
  if (!canMineAsteroid(spacecraftKey, asteroid.size, asteroid.kind)) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      asteroid.kind === 'asteroid'
        ? 'Only miners work asteroids; massive ones need a large miner'
        : 'Only salvagers recover debris and wrecks'
    );
  }

  // Check station has enough available (unlocked) spacecraft of this type
  const stationScraft = await findStationSpacecraftByKey(db, stationId, spacecraftKey);
  if (!stationScraft) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'No spacecraft of this type at station');
  }
  const available = stationScraft.amount - stationScraft.lockedAmount;
  if (available < assignedAmount) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `Only ${available} spacecraft available (${assignedAmount} requested)`
    );
  }

  const departedAt = context.now;
  const assignmentId = await db.transaction(async (tx) => {
    // Station first, like the tick's mining return, which reroutes miners of this station.
    if (!(await findOwnedStationForUpdate(tx, stationId, userId))) {
      throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
    }
    if (!(await findAsteroidForUpdate(tx, asteroidId))) {
      throw new AppError(ErrorCode.NOT_FOUND, 'Asteroid not found');
    }
    await assertRoomInFlight(tx, stationId, [{ spacecraftKey, amount: assignedAmount }]);
    if (!(await reserveSpacecraft(tx, stationScraft.id, assignedAmount))) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Spacecraft were assigned by another request');
    }
    return launchReservedMiners(
      tx,
      {
        station,
        stationSpacecraftId: stationScraft.id,
        spacecraftKey,
        asteroid,
        amount: assignedAmount,
        departedAt,
        warp: params.warp,
      },
      context
    );
  });
  return { id: assignmentId };
};

/** Creates the assignment and its outbound trip for miners already reserved at the station. */
export async function launchReservedMiners(
  tx: Tx,
  params: {
    station: { id: string; x: number; y: number };
    stationSpacecraftId: string;
    spacecraftKey: string;
    asteroid: { id: string; x: number; y: number };
    /** Ships that leave now. */
    amount: number;
    /** Further ships of the group, docked and not reserved, that the Dock has no room for yet. */
    waitingAmount?: number;
    departedAt: Date;
    // known-limit: rerouted and autonomous launches never warp; lift once players ask for it.
    warp?: boolean;
  },
  context: GameExecutionContext
): Promise<string> {
  const { station, asteroid, departedAt, amount, waitingAmount = 0 } = params;
  const warp = params.warp ?? false;
  const { crew } = requireSpacecraft(params.spacecraftKey);
  if (warp) {
    const distance = calcDistance(station, asteroid);
    await payRequestedWarp(tx, station.id, warpCost(distance, crew * amount, 2));
  }
  const assignmentId = await insertAsteroidAssignment(tx, {
    id: context.nextId('assignment'),
    asteroidId: asteroid.id,
    stationId: station.id,
    spacecraftKey: params.spacecraftKey,
    assignedAmount: amount + waitingAmount,
    waitingAmount,
    assignedAt: departedAt,
    status: 'traveling_to_asteroid',
    warp,
  });
  if (amount > 0) await sendMinersOut(tx, { ...params, assignmentId, warp }, context);
  return assignmentId;
}

/** The outbound leg of a mining group; the whole group launches together and fans out on the map. */
export async function sendMinersOut(
  tx: Tx,
  params: {
    station: { id: string; x: number; y: number };
    asteroid: { id: string; x: number; y: number };
    assignmentId: string;
    stationSpacecraftId: string;
    spacecraftKey: string;
    amount: number;
    departedAt: Date;
    /** Paid by the caller. */
    warp: boolean;
  },
  context: GameExecutionContext
): Promise<void> {
  const { station, asteroid, departedAt, warp } = params;
  const { speed } = requireSpacecraft(params.spacecraftKey);
  const baseArrivesAt = calcArrivesAt(departedAt, calcDistance(station, asteroid), speed);
  await insertTrip(tx, {
    id: context.nextId('trip'),
    stationSpacecraftId: params.stationSpacecraftId,
    assignmentId: params.assignmentId,
    groupSize: params.amount,
    fromType: 'station',
    fromId: station.id,
    fromX: station.x,
    fromY: station.y,
    toType: 'asteroid',
    toId: asteroid.id,
    toX: asteroid.x,
    toY: asteroid.y,
    departedAt,
    arrivesAt: await applyTravelSpeed(tx, station.id, baseArrivesAt, departedAt, warp),
    purpose: 'mine',
    warp,
    createdAt: departedAt,
  });
}

export const requestAsteroidAssignmentRecall = async (
  params: {
    assignmentId: string;
    asteroidId: string;
    userId: string;
    amount?: number;
  },
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<boolean> => {
  const amount = params.amount ?? 1;
  if (!Number.isInteger(amount) || amount < 1) return false;

  const db = getDb();
  return addAssignmentRecallRequest(db, {
    assignmentId: params.assignmentId,
    asteroidId: params.asteroidId,
    userId: params.userId,
    amount,
    requestedAt: context.now,
  });
};

/** Locks the trips of the station's mining groups, which a tick claims before the station. */
export async function lockStationMiningTrips(tx: Tx, stationId: string) {
  const fleet = await listStationSpacecraftsByStations(tx, [stationId]);
  if (fleet.length === 0) return [];
  const trips = await listTravelingTripsBySpacecraftForUpdate(
    tx,
    fleet.map((row) => row.id)
  );
  return trips.filter((trip) => trip.purpose === 'mine' || trip.purpose === 'mining_return');
}

/**
 * Ends the station's mining at once: ships dock, and their load is stored as far as it fits. The
 * caller holds the trips (`lockStationMiningTrips`) and then the station.
 */
export async function endStationMining(tx: Tx, stationId: string, now: Date): Promise<void> {
  // Again, for groups that left before the station was locked.
  const trips = await lockStationMiningTrips(tx, stationId);
  const cargo: ResourceMap = {};
  for (const trip of trips) {
    await cancelTrip(tx, trip.id);
    for (const [key, amount] of entriesOf(trip.cargoManifest ?? {})) {
      cargo[key] = (cargo[key] ?? 0) + amount;
    }
  }
  await creditStationResources(tx, stationId, cargo);

  const assignments = await listAsteroidAssignmentsByStations(tx, [stationId]);
  const asteroidIds = [...new Set(assignments.map(({ asteroidId }) => asteroidId))].sort();
  // Asteroids before assignments and fleet rows, like a returning group.
  for (const id of asteroidIds) await findAsteroidForUpdate(tx, id);
  await deleteStationAssignments(tx, stationId);
  for (const trip of trips) {
    await releaseSpacecraftClamped(tx, trip.stationSpacecraftId, trip.groupSize);
  }
  for (const id of asteroidIds) await clearIfMinedOut(tx, id, now);
}

/** Normally the last group to come home clears an empty asteroid away. */
export async function clearIfMinedOut(tx: Tx, asteroidId: string, now: Date) {
  if (
    (await sumAsteroidRemainingAmount(tx, asteroidId)) <= 0 &&
    !(await hasAsteroidAssignments(tx, asteroidId))
  ) {
    await deleteMinedOutAsteroid(tx, asteroidId, utcDay(now));
  }
}

/** Ends the job of one group whose trip was cancelled; the caller holds its station. */
export async function endGroupMining(tx: Tx, trip: TripRow, now: Date): Promise<void> {
  const asteroidId = trip.purpose === 'mine' ? trip.toId : trip.fromId;
  await findAsteroidForUpdate(tx, asteroidId);
  if (trip.assignmentId) await deleteAsteroidAssignment(tx, trip.assignmentId);
  await clearIfMinedOut(tx, asteroidId, now);
}

export const getStationMiningAssignments = async (
  stationId: string,
  userId: string
): Promise<StationMiningAssignment[]> => {
  const db = getDb();

  const [{ visibleResources }, coverages, revealedIds] = await Promise.all([
    getStationResearchModifiers(db, stationId),
    getUserScannerCoverages(userId),
    getUserRevealedAsteroidIds(userId),
  ]);
  const rows = await listStationAssignmentsWithAsteroid(db, stationId, visibleResources);

  return rows.map((r) => {
    // Same rule as the asteroid detail.
    const scanned = isAsteroidScanned(coverages, revealedIds, {
      id: r.asteroidId,
      x: r.asteroidX,
      y: r.asteroidY,
    });
    return {
      id: r.id,
      asteroidId: r.asteroidId,
      asteroidX: r.asteroidX,
      asteroidY: r.asteroidY,
      asteroidSize: r.asteroidSize,
      asteroidPrimaryResourceKey: scanned ? r.asteroidPrimaryResourceKey : null,
      asteroidRemainingAmount: scanned ? r.asteroidRemainingAmount : null,
      spacecraftKey: r.spacecraftKey,
      spacecraftName: requireSpacecraft(r.spacecraftKey).name,
      spacecraftMiningRate: requireSpacecraft(r.spacecraftKey).miningRate,
      assignedAmount: r.assignedAmount,
      waitingAmount: r.waitingAmount,
      assignedAt: r.assignedAt.toISOString(),
      status: r.status,
      recallRequestedAt: r.recallRequestedAt?.toISOString() ?? null,
      recallRequestedAmount: r.recallRequestedAmount,
    };
  });
};
