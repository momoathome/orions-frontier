import { randomUUID } from 'node:crypto';
import { getSpacecraft, resources as resourceConfig } from '@orions-frontier/game-config';
import {
  AppError,
  entriesOf,
  ErrorCode,
  type AdminGrant,
  type AdminMoveTargets,
  type AdminStationActionRequest,
  type LogbookData,
} from '@orions-frontier/shared';
import { getDb, type QueryDb, type Tx } from '../../lib/db/index.js';
import { createRealtimeExecutionContext, gameNow } from '../../lib/game-execution-context.js';
import { publishUserEvent } from '../../lib/realtime.js';
import { calcDistance } from '../../lib/travel.js';
import { WORLD_CONFIG } from '../../lib/world-config.js';
import { touchAllianceCoverage } from '../alliance/index.js';
import { insertAdminAction } from '../auth/index.js';
import { findOpenAttackLandsAt } from '../combat/index.js';
import { recordOperatorGrant, recordStationChange } from '../logbook/index.js';
import {
  assignSpawnSlot,
  findFreeSpawnSlotForUpdate,
  listAsteroidAssignmentsByStations,
  listFreeSpawnSlots,
  releaseSpawnSlots,
} from '../map/index.js';
import { endStationMining, lockStationMiningTrips } from '../mining/index.js';
import { listSettlerTargetSectors, lockUserWorldMissions } from '../missions/index.js';
import {
  addRewardSpacecraft,
  creditStationResources,
  findActiveStation,
  findStationForUpdate,
  listActiveStationsWithSectorByUser,
  listStationResources,
  lockStationCreation,
  updateStation,
} from '../station/index.js';

type Station = NonNullable<Awaited<ReturnType<typeof findActiveStation>>>;

const noStation = () => new AppError(ErrorCode.NOT_FOUND, 'No such station');
const refuse = (message: string) => new AppError(ErrorCode.INVALID_INPUT, message);

const sectorKey = (sector: { sectorX: number; sectorY: number }) =>
  `${sector.sectorX},${sector.sectorY}`;

/** Sectors the station cannot move to: the owner has another one there, or a settler on its way. */
async function takenSectors(db: QueryDb, station: Station): Promise<Set<string>> {
  const owned = await listActiveStationsWithSectorByUser(db, station.userId);
  const settling = await listSettlerTargetSectors(db, station.userId);
  return new Set([...owned.filter(({ id }) => id !== station.id), ...settling].map(sectorKey));
}

/** known-limit: lists every free slot of the world; page them once there are thousands. */
export async function getMoveTargets(stationId: string): Promise<AdminMoveTargets> {
  const db = getDb();
  const station = await findActiveStation(db, stationId);
  if (!station) throw noStation();
  const [taken, free, blockedUntil, assignments] = await Promise.all([
    takenSectors(db, station),
    listFreeSpawnSlots(db),
    findOpenAttackLandsAt(db, stationId),
    listAsteroidAssignmentsByStations(db, [stationId]),
  ]);
  return {
    blockedUntil: blockedUntil?.toISOString() ?? null,
    miningGroups: assignments.length,
    slots: free
      .filter((row) => !taken.has(sectorKey(row)))
      .map(({ slot, sectorX, sectorY }) => ({
        id: slot.id,
        sectorX,
        sectorY,
        x: slot.x,
        y: slot.y,
        distance: calcDistance(station, slot),
      }))
      .sort((a, b) => a.distance - b.distance),
  };
}

type StationChange = LogbookData['station_changed_by_operator'];

async function renameStation(tx: Tx, station: Station, name: string): Promise<StationChange> {
  if (station.name === name) throw refuse('The station already has this name');
  await updateStation(tx, station.id, { name });
  return { change: 'renamed', name, previousName: station.name, sector: null };
}

/**
 * Puts the station on another free slot. Flights under way know it by its id and land there on
 * time; only mining ends, because its groups would shuttle to their old asteroids for good.
 * known-limit: those flights, and the way of a settler from here, look wrong on the map until they
 * land; redraw their paths here if moves become common.
 */
async function moveStation(
  tx: Tx,
  station: Station,
  slotId: string,
  now: Date
): Promise<StationChange> {
  // known-limit: an attack launched in this very moment slips through and is fought at the new place.
  if (await findOpenAttackLandsAt(tx, station.id)) {
    throw refuse('An attack on or from this station is under way');
  }
  await lockStationCreation(tx);
  const target = await findFreeSpawnSlotForUpdate(tx, { slotId });
  if (!target) {
    throw new AppError(ErrorCode.ALREADY_EXISTS, 'This slot was just taken.', {
      reason: 'slot_taken',
    });
  }
  if ((await takenSectors(tx, station)).has(sectorKey(target))) {
    throw refuse('The owner has another station or a settler on its way in that sector');
  }
  await endStationMining(tx, station.id, now);
  // First, because a station holds at most one slot.
  await releaseSpawnSlots(tx, station.id);
  await assignSpawnSlot(tx, target.slot.id, station.id);
  const { x, y, sectorId } = target.slot;
  await updateStation(tx, station.id, {
    x,
    y,
    sectorId,
    chunkX: Math.floor(x / WORLD_CONFIG.CHUNK_SIZE),
    chunkY: Math.floor(y / WORLD_CONFIG.CHUNK_SIZE),
  });
  await touchAllianceCoverage(tx, station.userId);
  return {
    change: 'moved',
    name: station.name,
    previousName: null,
    sector: { x: target.sectorX, y: target.sectorY },
  };
}

/** Gives what the operator chose, all of it or nothing: storage, Dock and Hangar keep their limits. */
async function grantToStation(tx: Tx, station: Station, grant: AdminGrant, now: Date) {
  const unknown = grant.ships.find(({ spacecraftKey }) => !getSpacecraft(spacecraftKey));
  if (unknown) throw refuse('There is no such ship');
  const credited = await creditStationResources(tx, station.id, grant.resources);
  for (const [key, amount] of entriesOf(grant.resources)) {
    const fits = credited[key] ?? 0;
    if (fits < amount) {
      throw refuse(
        `The storage has room for only ${fits.toLocaleString('en-US')} more ${resourceConfig[key].name}`
      );
    }
  }
  const context = createRealtimeExecutionContext(now);
  for (const { spacecraftKey, amount } of grant.ships) {
    await addRewardSpacecraft(tx, station.id, spacecraftKey, amount, context);
  }
}

/** Renames or moves a station or gives it something, logs it and tells the owner, all or nothing. */
export async function applyStationAction(
  adminId: string,
  stationId: string,
  request: AdminStationActionRequest,
  now = gameNow()
): Promise<void> {
  const db = getDb();
  const found = await findActiveStation(db, stationId);
  if (!found) throw noStation();
  const { userId } = found;
  await db.transaction(async (tx) => {
    // No settler of the owner starts or lands meanwhile, and the account is not deleted.
    await lockUserWorldMissions(tx, userId);
    // Trips before the station, like the tick, which claims an arrival first.
    if (request.action === 'move_station') await lockStationMiningTrips(tx, stationId);
    const station = await findStationForUpdate(tx, stationId);
    if (!station || station.destroyedAt) throw noStation();
    if (request.action === 'grant') {
      const { grant } = request;
      await grantToStation(tx, station, grant, now);
      await recordOperatorGrant(tx, {
        eventId: randomUUID(),
        userId,
        station,
        data: grant,
        occurredAt: now,
      });
      await insertAdminAction(tx, {
        adminId,
        userId,
        stationId,
        action: request.action,
        granted: grant,
        createdAt: now,
      });
      return;
    }
    const change =
      request.action === 'rename_station'
        ? await renameStation(tx, station, request.name)
        : await moveStation(tx, station, request.slotId, now);
    const moved = change.change === 'moved';
    await recordStationChange(tx, {
      eventId: randomUUID(),
      userId,
      stationId,
      data: change,
      occurredAt: now,
    });
    await insertAdminAction(tx, {
      adminId,
      userId,
      stationId,
      action: request.action,
      previousName: change.previousName,
      previousX: moved ? station.x : null,
      previousY: moved ? station.y : null,
      createdAt: now,
    });
  });
  if (request.action === 'grant') {
    const stock = await listStationResources(db, stationId);
    publishUserEvent(userId, 'resources_updated', {
      stationId,
      resources: Object.fromEntries(stock.map((row) => [row.resourceKey, row.amount])),
    });
  }
  publishUserEvent(userId, 'stations_changed', {});
}
