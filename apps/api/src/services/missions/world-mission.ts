import {
  AppError,
  type KnownSector,
  ErrorCode,
  type FrontierResponse,
  type SectorMapResponse,
  type ResourceMap,
  type WorldMission,
  required,
} from '@orions-frontier/shared';
import {
  colonyCargoProblem,
  dronePrice,
  dronePriceBaseAfterLaunch,
  missionCraft,
  requireSpacecraft,
  SETTLER_KEY,
  VOYAGER_DRONE,
  warpCost,
} from '@orions-frontier/game-config';
import { getDb, type QueryDb, type Tx } from '../../lib/db/index.js';
import {
  cancelFailingWorldMission,
  countMovingWorldMissionsByUser,
  findDronePriceBaseAt,
  findDueWorldMissionForUpdate,
  findUserWorldMissionForUpdate,
  hasTravelingWorldMission,
  insertWorldMission,
  listDueWorldMissionIds,
  listSettlerTargetSectors,
  listWorldMissionsByUser,
  lockUserWorldMissions,
  recordWorldMissionFailure,
  updateWorldMission,
  type WorldMissionRow,
} from './repositories/world-missions.js';
import { WORLD_CONFIG } from '../../lib/world-config.js';
import {
  calcArrivesAt,
  calcDistance,
  calcTravelHours,
  interpolateWorldPosition,
} from '../../lib/travel.js';
import { publishUserEvent } from '../../lib/realtime.js';
import { logger as rootLogger } from '../../lib/logger.js';
import { SETTLE_FAILURES_NEEDING_REPAIR } from '../../lib/settle-failures.js';
import { recordProgress } from '../achievements/index.js';
import { insertTrip } from '../fleet/index.js';
import {
  addDockedSpacecraft,
  addLockedSpacecraft,
  assertRoomInFlight,
  creditStationResources,
  insertSeededStation,
  payStationCosts,
  reserveSpacecraft,
  takeLockedSpacecraft,
  countActiveStationsByUser,
  findOwnedStationInSector,
  findOwnedStationWithSector,
  findOwnedStationWithSectorForUpdate,
  findStationSpacecraftByKey,
  listActiveStationsByUser,
  listActiveStationSectorsByUser,
  lockStationCreation,
  payRequestedWarp,
} from '../station/index.js';
import {
  assignSpawnSlot,
  ensureSector,
  findFreeSpawnSlotForUpdate,
  findSpawnSlot,
  isUnknownFrontierCoordinate,
  listFrontierCoordinates,
  listNearestSectors,
  listSectorsWithFeatures,
  listSlotViews,
} from '../map/index.js';
import {
  applyTravelSpeed,
  getResearchModifiers,
  getStationResearchModifiers,
} from '../research/index.js';
import {
  createRealtimeExecutionContext,
  resolveGameExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';
import {
  completionEventId,
  type PlaytestCompletionEvent,
  type WorldMissionCompletedEvent,
} from '../../lib/completion-events.js';

const logger = rootLogger.child({ name: 'world-missions' });

const sectorCenter = (sectorX: number, sectorY: number) => ({
  x: sectorX * WORLD_CONFIG.SECTOR.WIDTH,
  y: sectorY * WORLD_CONFIG.SECTOR.HEIGHT,
});

/** Research gates for expeditions and the colony limit; shared by the frontier view and the starts. */
async function worldMissionLimits(db: QueryDb, userId: string) {
  const [modifiers, expeditions, stationCount, colonizations] = await Promise.all([
    getResearchModifiers(userId, db),
    countMovingWorldMissionsByUser(db, userId, 'expedition'),
    countActiveStationsByUser(db, userId),
    countMovingWorldMissionsByUser(db, userId, 'colonization'),
  ]);
  return {
    expeditions: {
      active: expeditions,
      canExplore: modifiers.canExplore,
    },
    colonization: {
      stations: stationCount + colonizations,
      limit: modifiers.stationLimit,
    },
  };
}

export async function getFrontierTargets(
  userId: string,
  stationId: string
): Promise<FrontierResponse> {
  const db = getDb();
  const station = await findOwnedStationWithSector(db, stationId, userId);
  if (!station) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');

  const [frontier, modifiers, limits, priceBaseAt] = await Promise.all([
    listFrontierCoordinates(db, station, WORLD_CONFIG.SECTOR, 32),
    getStationResearchModifiers(db, stationId),
    worldMissionLimits(db, userId),
    findDronePriceBaseAt(db, userId),
  ]);

  const targets = frontier
    .map(({ sectorX, sectorY }) => {
      const center = sectorCenter(sectorX, sectorY);
      const distance = calcDistance(station, center);
      return {
        sectorX,
        sectorY,
        ...center,
        distance,
        travelHours: calcTravelHours(distance, VOYAGER_DRONE.speed) / modifiers.speed,
      };
    })
    .sort(
      (left, right) =>
        left.distance - right.distance ||
        left.sectorY - right.sectorY ||
        left.sectorX - right.sectorX
    );
  const { costs, factor, halvesAt } = dronePrice(priceBaseAt, createRealtimeExecutionContext().now);
  const price = { costs, factor, halvesAt: halvesAt?.toISOString() ?? null };
  return { targets, ...limits, expeditions: { ...limits.expeditions, price } };
}

/** The map's sector layer: sectors, slots, settler travel times, frontier targets. */
export async function getSectorMap(userId: string, stationId: string): Promise<SectorMapResponse> {
  const db = getDb();
  const station = await findOwnedStationWithSector(db, stationId, userId);
  if (!station) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
  // known-limit: sends every sector and slot of the world; page by viewport once worlds grow.
  const [frontier, sectors, slots, modifiers, ownStations, settlers] = await Promise.all([
    getFrontierTargets(userId, stationId),
    listSectorsWithFeatures(db),
    listSlotViews(db),
    getStationResearchModifiers(db, stationId),
    listActiveStationSectorsByUser(db, userId),
    listSettlerTargetSectors(db, userId),
  ]);
  const sectorKey = (at: { sectorX: number; sectorY: number }) => `${at.sectorX},${at.sectorY}`;
  const stationSectors = new Set(ownStations.map(sectorKey));
  const settlerSectors = new Set(settlers.map(sectorKey));
  // The same rule as in `startColonization`, so the map marks these slots before a start fails.
  const blockedBy = (slot: { sectorX: number; sectorY: number }) => {
    if (stationSectors.has(sectorKey(slot))) return 'station';
    return settlerSectors.has(sectorKey(slot)) ? 'settler' : null;
  };
  const settlerSpeed = requireSpacecraft(SETTLER_KEY).speed;
  // Places for colonies stay hidden until Colony Logistics raises the limit above the home station.
  const canColonize = modifiers.stationLimit > 1;
  const visibleSlots = slots.filter((slot) => canColonize || slot.state === 'occupied');
  return {
    ...frontier,
    sectorSize: { width: WORLD_CONFIG.SECTOR.WIDTH, height: WORLD_CONFIG.SECTOR.HEIGHT },
    sectors,
    slots: visibleSlots.map((slot) => {
      const distance = calcDistance(station, slot);
      return {
        ...slot,
        distance,
        travelHours: calcTravelHours(distance, settlerSpeed) / modifiers.speed,
        blockedBy: blockedBy(slot),
      };
    }),
  };
}

export async function getKnownSectors(userId: string, stationId: string): Promise<KnownSector[]> {
  const db = getDb();
  const station = await findOwnedStationWithSector(db, stationId, userId);
  if (!station) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
  const [sectorRows, ownStations, modifiers] = await Promise.all([
    listNearestSectors(db, station, WORLD_CONFIG.SECTOR, 32),
    listActiveStationSectorsByUser(db, userId),
    getStationResearchModifiers(db, stationId),
  ]);
  const ownSectorIds = new Set(ownStations.map((entry) => entry.sectorId));
  const settlerSpeed = requireSpacecraft(SETTLER_KEY).speed;
  return sectorRows
    .map((sector): KnownSector => {
      const center = sectorCenter(sector.sectorX, sector.sectorY);
      const distance = calcDistance(station, center);
      return {
        id: sector.id,
        sectorX: sector.sectorX,
        sectorY: sector.sectorY,
        hasOwnStation: ownSectorIds.has(sector.id),
        ...center,
        distance,
        travelHours: calcTravelHours(distance, settlerSpeed) / modifiers.speed,
      };
    })
    .sort(
      (left, right) =>
        left.distance - right.distance ||
        left.sectorY - right.sectorY ||
        left.sectorX - right.sectorX
    );
}

export async function startExpedition(
  params: {
    userId: string;
    stationId: string;
    sectorX: number;
    sectorY: number;
    warp?: boolean;
  },
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<WorldMission> {
  const db = getDb();
  const mission = await db.transaction(async (tx) => {
    await lockUserWorldMissions(tx, params.userId);
    const station = await findOwnedStationWithSectorForUpdate(tx, params.stationId, params.userId);
    if (!station) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
    // Expeditions have no limit; Long-Range Survey only opens them.
    const { expeditions } = await worldMissionLimits(tx, params.userId);
    if (!expeditions.canExplore) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Requires Long-Range Survey');
    }

    if (!(await isUnknownFrontierCoordinate(tx, params.sectorX, params.sectorY))) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Target is not an unknown frontier sector');
    }
    const active = await hasTravelingWorldMission(tx, {
      userId: params.userId,
      missionType: 'expedition',
      sectorX: params.sectorX,
      sectorY: params.sectorY,
    });
    if (active) throw new AppError(ErrorCode.ALREADY_EXISTS, 'Expedition already underway');

    const departedAt = context.now;
    // The lock above serializes the account's launches, so two at once never pay the same price.
    const priceBaseAt = await findDronePriceBaseAt(tx, params.userId);
    const { costs } = dronePrice(priceBaseAt, departedAt);
    const short = await payStationCosts(tx, station.id, costs);
    if (short) throw new AppError(ErrorCode.VALIDATION_ERROR, `Insufficient ${short.resourceKey}`);
    const target = sectorCenter(params.sectorX, params.sectorY);
    const distance = calcDistance(station, target);
    const warp = params.warp ?? false;
    // The crewless drone warps like one crew place.
    if (warp) await payRequestedWarp(tx, station.id, warpCost(distance, 1, 1));
    const arrivesAt = await applyTravelSpeed(
      tx,
      station.id,
      calcArrivesAt(departedAt, distance, VOYAGER_DRONE.speed),
      departedAt,
      warp
    );
    return insertWorldMission(tx, {
      id: context.nextId('world-mission'),
      userId: params.userId,
      originStationId: station.id,
      spacecraftKey: VOYAGER_DRONE.key,
      missionType: 'expedition',
      targetSectorX: params.sectorX,
      targetSectorY: params.sectorY,
      departedAt,
      arrivesAt,
      warp,
      dronePriceBaseAt: dronePriceBaseAfterLaunch(priceBaseAt, departedAt),
      createdAt: context.now,
    });
  });
  return toWorldMission(mission);
}

/**
 * Sends a settler with its cargo to a free slot of a known sector. Ship and cargo leave the origin
 * in this transaction, and the slot stays reserved until the colony is founded.
 */
export async function startColonization(
  params: {
    userId: string;
    stationId: string;
    slotId: string;
    cargo: ResourceMap;
    name: string;
    warp?: boolean;
  },
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<WorldMission> {
  const cargoProblem = colonyCargoProblem(params.cargo);
  if (cargoProblem) throw new AppError(ErrorCode.VALIDATION_ERROR, cargoProblem);
  const db = getDb();
  const mission = await db.transaction(async (tx) => {
    await lockUserWorldMissions(tx, params.userId);
    const station = await findOwnedStationWithSectorForUpdate(tx, params.stationId, params.userId);
    if (!station) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
    const { colonization } = await worldMissionLimits(tx, params.userId);
    if (colonization.stations >= colonization.limit) {
      throw new AppError(
        ErrorCode.VALIDATION_ERROR,
        `Colony limit reached (${colonization.stations}/${colonization.limit}): research Colony Logistics`
      );
    }
    // Same lock as a new player's founding, so the free check below sees every claim.
    await lockStationCreation(tx);
    const target = await findFreeSpawnSlotForUpdate(tx, { slotId: params.slotId });
    if (!target) {
      throw new AppError(ErrorCode.ALREADY_EXISTS, 'This slot was just taken.', {
        reason: 'slot_taken',
      });
    }
    const existing = await findOwnedStationInSector(tx, params.userId, target.slot.sectorId);
    if (existing) throw new AppError(ErrorCode.ALREADY_EXISTS, 'You already have a station there');
    // The user lock above serializes own starts, so a settler still flying there is seen too.
    const underway = await hasTravelingWorldMission(tx, {
      userId: params.userId,
      missionType: 'colonization',
      sectorX: target.sectorX,
      sectorY: target.sectorY,
    });
    if (underway) {
      throw new AppError(ErrorCode.ALREADY_EXISTS, 'You already have a settler on its way there');
    }

    await assertRoomInFlight(tx, station.id, [{ spacecraftKey: SETTLER_KEY, amount: 1 }]);
    const settler = await findStationSpacecraftByKey(tx, station.id, SETTLER_KEY);
    if (!settler || !(await reserveSpacecraft(tx, settler.id, 1))) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'No settler is available');
    }
    await takeLockedSpacecraft(tx, settler.id);
    const short = await payStationCosts(tx, station.id, params.cargo);
    if (short) throw new AppError(ErrorCode.VALIDATION_ERROR, `Insufficient ${short.resourceKey}`);

    const departedAt = context.now;
    const distance = calcDistance(station, target.slot);
    const settlerCraft = requireSpacecraft(SETTLER_KEY);
    const warp = params.warp ?? false;
    if (warp) await payRequestedWarp(tx, station.id, warpCost(distance, settlerCraft.crew, 1));
    const arrivesAt = await applyTravelSpeed(
      tx,
      station.id,
      calcArrivesAt(departedAt, distance, settlerCraft.speed),
      departedAt,
      warp
    );
    return insertWorldMission(tx, {
      id: context.nextId('world-mission'),
      userId: params.userId,
      originStationId: station.id,
      spacecraftKey: SETTLER_KEY,
      missionType: 'colonization',
      targetSectorX: target.sectorX,
      targetSectorY: target.sectorY,
      targetX: target.slot.x,
      targetY: target.slot.y,
      targetSlotId: target.slot.id,
      cargo: params.cargo,
      colonyName: params.name,
      departedAt,
      arrivesAt,
      warp,
      createdAt: context.now,
    });
  });
  return toWorldMission(mission);
}

/**
 * Turns a settler under way back to its origin. The mission ends and frees its slot; ship and cargo
 * fly home as a `relocate` trip that takes as long as the settler was out. Warp fuel stays spent.
 */
export async function recallColonization(
  userId: string,
  missionId: string,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<WorldMission> {
  const { now } = context;
  const mission = await getDb().transaction(async (tx) => {
    // The same lock as an arrival: the settler either lands or turns back, never both.
    await lockUserWorldMissions(tx, userId);
    const flying = await findUserWorldMissionForUpdate(tx, missionId, userId);
    if (!flying) throw new AppError(ErrorCode.NOT_FOUND, 'Mission not found');
    if (flying.missionType !== 'colonization') {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'A Voyager drone cannot be recalled');
    }
    if (flying.status !== 'traveling' || flying.arrivesAt <= now) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'The settler is no longer on its way');
    }
    const home = await findOwnedStationWithSectorForUpdate(tx, flying.originStationId, userId);
    if (!home) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'The station it came from is gone');
    }
    if (flying.targetX === null || flying.targetY === null) {
      throw new Error('Colonization mission has no target position');
    }
    const turn = interpolateWorldPosition(
      {
        fromX: home.x,
        fromY: home.y,
        toX: flying.targetX,
        toY: flying.targetY,
        departedAt: flying.departedAt,
        arrivesAt: flying.arrivesAt,
      },
      now
    );
    await updateWorldMission(tx, flying.id, { status: 'cancelled' });
    // known-limit: the returning crew may exceed the Dock if its places were filled meanwhile;
    // check the room here if players use this to grow beyond it.
    const rowId = await addLockedSpacecraft(tx, {
      id: context.nextId('station-spacecraft'),
      stationId: home.id,
      spacecraftKey: flying.spacecraftKey,
      amount: 1,
      createdAt: now,
      updatedAt: now,
    });
    await insertTrip(tx, {
      id: context.nextId('trip'),
      stationSpacecraftId: required(rowId, 'settler row'),
      groupSize: 1,
      fromType: 'station',
      fromId: home.id,
      fromX: turn.x,
      fromY: turn.y,
      toType: 'station',
      toId: home.id,
      toX: home.x,
      toY: home.y,
      departedAt: now,
      arrivesAt: new Date(2 * now.getTime() - flying.departedAt.getTime()),
      purpose: 'relocate',
      warp: flying.warp,
      cargoManifest: flying.cargo,
      createdAt: now,
    });
    return { ...flying, status: 'cancelled' as const };
  });
  publishUserEvent(userId, 'world_mission_recalled', { missionId });
  return toWorldMission(mission);
}

/**
 * Ends a mission that fails to complete: the settler docks at its origin, or at another station of
 * the owner if that is gone, and its cargo is stored as far as it fits. A drone is given up for its
 * basic price. Undefined if the mission does not fail (any more). The caller holds the user's lock.
 */
export async function bringWorldMissionHome(tx: Tx, missionId: string, now: Date) {
  const mission = await cancelFailingWorldMission(tx, missionId);
  if (!mission) return undefined;
  const own = await listActiveStationsByUser(tx, mission.userId);
  const home = own.find(({ id }) => id === mission.originStationId) ?? own[0];
  if (!home) {
    throw new AppError(ErrorCode.INVALID_INPUT, 'The owner has no station left to return to');
  }
  const drone = mission.missionType === 'expedition';
  const credited = await creditStationResources(
    tx,
    home.id,
    drone ? VOYAGER_DRONE.costs : (mission.cargo ?? {})
  );
  if (!drone) {
    await addDockedSpacecraft(tx, {
      id: createRealtimeExecutionContext(now).nextId('station-spacecraft'),
      stationId: home.id,
      spacecraftKey: mission.spacecraftKey,
      amount: 1,
      createdAt: now,
      updatedAt: now,
    });
  }
  return { mission, home, credited };
}

const toWorldMission = (mission: WorldMissionRow): WorldMission => ({
  id: mission.id,
  originStationId: mission.originStationId,
  missionType: mission.missionType,
  targetSectorX: mission.targetSectorX,
  targetSectorY: mission.targetSectorY,
  targetX: mission.targetX,
  targetY: mission.targetY,
  colonyName: mission.colonyName,
  cargo: mission.cargo,
  status: mission.status,
  spacecraftName: missionCraft(mission.spacecraftKey).name,
  departedAt: mission.departedAt.toISOString(),
  arrivesAt: mission.arrivesAt.toISOString(),
});

/** Newest first, one page at a time. */
export async function getUserWorldMissions(
  userId: string,
  page: { limit: number; offset: number }
): Promise<WorldMission[]> {
  const rows = await listWorldMissionsByUser(getDb(), userId, page);
  return rows.map(toWorldMission);
}

export interface WorldMissionCompletionResult {
  completed: number;
  failed: number;
  events: PlaytestCompletionEvent[];
}

/**
 * One failing mission is logged, counted and retried later with a growing delay; the others
 * still complete.
 */
/** `retryFrom` anchors the backoff of a failure; catch-up passes run at an earlier `now`. */
export async function completeDueWorldMissions(
  contextOrNow?: GameExecutionContext | Date,
  retryFrom?: Date
): Promise<WorldMissionCompletionResult> {
  const context = resolveGameExecutionContext(contextOrNow);
  const { now } = context;
  const db = getDb();
  const due = await listDueWorldMissionIds(db, now);
  let completed = 0;
  let failed = 0;
  const events: PlaytestCompletionEvent[] = [];

  for (const candidate of due) {
    try {
      const completion = await completeWorldMission(candidate, context);
      if (!completion) continue;
      completed += 1;
      events.push(...completion);
    } catch (error) {
      failed += 1;
      const failures = await recordWorldMissionFailure(db, candidate.id, retryFrom ?? now);
      logger.error(
        { missionId: candidate.id, failures, err: error },
        failures >= SETTLE_FAILURES_NEEDING_REPAIR
          ? 'World mission keeps failing to complete; needs repair'
          : 'Failed to complete world mission'
      );
    }
  }
  return { completed, failed, events };
}

type WorldMissionStage = WorldMissionCompletedEvent['stage'];

/** The drone charts its target sector for everyone and is spent. */
async function reachExpeditionTarget(
  tx: Tx,
  mission: WorldMissionRow,
  context: GameExecutionContext
) {
  await ensureSector(tx, mission.targetSectorX, mission.targetSectorY, context);
  await updateWorldMission(tx, mission.id, { status: 'arrived' });
}

/**
 * The settler becomes a station on its reserved slot, stocked with its cargo up to the new
 * warehouse. It brings no ships, and it lands even if its origin was destroyed meanwhile.
 */
async function foundColony(
  tx: Tx,
  mission: WorldMissionRow,
  context: GameExecutionContext
): Promise<string> {
  const slot = mission.targetSlotId ? await findSpawnSlot(tx, mission.targetSlotId) : undefined;
  if (!slot || slot.stationId || !mission.colonyName) {
    throw new Error('Colonization mission has no free slot to land on');
  }
  const station = await insertSeededStation(
    tx,
    {
      userId: mission.userId,
      name: mission.colonyName,
      sectorId: slot.sectorId,
      x: slot.x,
      y: slot.y,
    },
    context,
    {},
    // known-limit: prefab levels count as invested, so their debris share drops if the colony
    // falls; exclude them from the debris if allies start farming colonies.
    (await getResearchModifiers(mission.userId, tx)).colonyBuildingLevel
  );
  await assignSpawnSlot(tx, slot.id, station.id);
  await creditStationResources(tx, station.id, mission.cargo ?? {});
  await updateWorldMission(tx, mission.id, { status: 'arrived' });
  return station.id;
}

function worldMissionEvents(
  mission: WorldMissionRow,
  stage: WorldMissionStage,
  colonyStationId: string | null
): PlaytestCompletionEvent[] {
  const base = {
    occurredAt: mission.arrivesAt,
    userId: mission.userId,
    stationId: mission.originStationId,
    missionId: mission.id,
  };
  const events: PlaytestCompletionEvent[] = [
    {
      ...base,
      type: 'world_mission_completed',
      eventId: completionEventId('world_mission_completed', mission.id, stage),
      missionType: mission.missionType,
      stage,
    },
  ];
  if (colonyStationId) {
    events.push({
      ...base,
      type: 'colony_established',
      eventId: completionEventId('colony_established', mission.id),
      colonyStationId,
      sectorX: mission.targetSectorX,
      sectorY: mission.targetSectorY,
    });
  }
  return events;
}

/** Completes one due mission; null if another worker got there first. */
async function completeWorldMission(
  candidate: { id: string; userId: string },
  context: GameExecutionContext
): Promise<PlaytestCompletionEvent[] | null> {
  const result = await getDb().transaction(async (tx) => {
    // User lock before the mission row, like starts: an arrival never commits between a start's checks.
    await lockUserWorldMissions(tx, candidate.userId);
    const mission = await findDueWorldMissionForUpdate(tx, candidate.id, context.now);
    if (!mission) return null;
    const eventContext = context.at(mission.arrivesAt);
    let stage: WorldMissionStage;
    let colonyStationId: string | null = null;
    if (mission.missionType === 'expedition') {
      stage = 'target_reached';
      await reachExpeditionTarget(tx, mission, eventContext);
    } else {
      stage = 'arrived';
      colonyStationId = await foundColony(tx, mission, eventContext);
    }
    const events = worldMissionEvents(mission, stage, colonyStationId);
    events.push(...(await recordProgress(tx, mission.arrivesAt, events)));
    return { mission, events };
  });
  if (!result) return null;
  const { mission, events } = result;
  publishUserEvent(mission.userId, 'world_mission_completed', {
    missionId: mission.id,
    missionType: mission.missionType,
  });
  return events;
}
