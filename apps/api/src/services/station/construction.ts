import {
  AppError,
  ErrorCode,
  QUEUE_LIMIT,
  buildingKeys,
  defenseUpgradeKeys,
  isOneOf,
  required,
  type BuildingLevels,
  type BuildingUpgradeCost,
  type BuildSlots,
  type RequirementBlocker,
  type ResearchLevels,
} from '@orions-frontier/shared';
import {
  calculateBuildingBuildTime,
  calculateDefenseUpgradeBuildTime,
  calculateDefenseUpgradeCost,
  discountedBuildingUpgradeCost,
  getBuilding,
  applyBuildingCostDiscount,
  getDefenseUpgrade,
  repairFactor,
  requirementBlockers,
  type ResearchModifiers,
} from '@orions-frontier/game-config';
import { getDb, type QueryDb, type Tx } from '../../lib/db/index.js';
import { publishUserEvent } from '../../lib/realtime.js';
import { queueJobDropped, type QueueJobDroppedEvent } from '../../lib/completion-events.js';
import {
  findStationBuildingByKeyForUpdate,
  insertStationBuildingIfMissing,
  listStationBuildings,
  updateStationBuilding,
  type StationBuildingRow,
} from './repositories/station-buildings.js';
import {
  deleteQueuedJob,
  insertQueuedJob,
  listStationQueue,
  type QueuedJobRow,
} from './repositories/queued-jobs.js';
import { listStationResources, payStationCosts } from './repositories/station-resources.js';
import { findOwnedStationForUpdate } from './repositories/stations.js';
import {
  createRealtimeExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';
import {
  applyConstructionSpeed,
  getResearchLevels,
  getStationResearchModifiers,
} from '../research/index.js';
import {
  describeBlockers,
  toBuildingLevels,
  toQueuedJob,
  toResourceMap,
} from './research-queue.js';
import { recordLogbookEvents } from '../logbook/index.js';
import { creditStationResources } from './resources.js';
import { peakLevelOf } from './peak-level.js';

export type StationJobKind = 'building' | 'defense';

interface UpgradeRules {
  label: string;
  startingLevel: number;
  maxLevel: number;
  /** Costs, time and requirements of a level up to `peak`, the highest ever, are a repair's. */
  cost: (level: number, modifiers: ResearchModifiers, peak: number) => BuildingUpgradeCost[];
  buildSeconds: (level: number, peak: number) => number;
  blockers: (
    level: number,
    research: ResearchLevels,
    built: BuildingLevels,
    peak: number
  ) => RequirementBlocker[];
}

/** Buildings and defenses share slots and the station queue; only these rules differ. */
function upgradeRules(kind: string, key: string): UpgradeRules | null {
  if (kind === 'building' && isOneOf(buildingKeys, key)) {
    return {
      label: 'Building',
      startingLevel: 1,
      maxLevel: getBuilding(key).maxLevel,
      cost: (level, modifiers, peak) =>
        discountedBuildingUpgradeCost(
          key,
          level,
          modifiers.buildingCost * repairFactor(level, peak)
        ),
      buildSeconds: (level, peak) =>
        calculateBuildingBuildTime(key, level) * repairFactor(level, peak),
      blockers: () => [],
    };
  }
  if (kind === 'defense' && isOneOf(defenseUpgradeKeys, key)) {
    const def = getDefenseUpgrade(key);
    return {
      label: 'Defense upgrade',
      startingLevel: def.startingLevel,
      maxLevel: def.maxLevel,
      cost: (level, _modifiers, peak) =>
        applyBuildingCostDiscount(
          calculateDefenseUpgradeCost(key, level),
          repairFactor(level, peak)
        ),
      buildSeconds: (level, peak) =>
        calculateDefenseUpgradeBuildTime(key, level) * repairFactor(level, peak),
      // Requirements unlock the first level only, and never block a repair.
      blockers: (level, research, built, peak) =>
        level === def.startingLevel + 1 && level > peak
          ? requirementBlockers(def.requirements, research, built)
          : [],
    };
  }
  return null;
}

const peakOf = (rows: StationBuildingRow[], key: string) =>
  peakLevelOf(rows.find((row) => row.buildingKey === key));

const countRunningUpgrades = (rows: StationBuildingRow[], now: Date) =>
  rows.filter((row) => row.upgradeEndsAt !== null && row.upgradeEndsAt > now).length;

/** Build slots in use by building and defense upgrades, and the jobs waiting for one. */
export async function getBuildSlots(stationId: string, now: Date): Promise<BuildSlots> {
  const db = getDb();
  const [rows, modifiers, queue] = await Promise.all([
    listStationBuildings(db, stationId),
    getStationResearchModifiers(db, stationId),
    listStationQueue(db, stationId),
  ]);
  return {
    used: countRunningUpgrades(rows, now),
    total: modifiers.buildSlots,
    running: rows
      .flatMap((row) =>
        row.upgradeEndsAt && row.upgradeEndsAt > now
          ? [
              {
                kind: isOneOf(buildingKeys, row.buildingKey)
                  ? ('building' as const)
                  : ('defense' as const),
                key: row.buildingKey,
                targetLevel: row.level + 1,
                endsAt: row.upgradeEndsAt.toISOString(),
                repair: row.level < peakLevelOf(row),
              },
            ]
          : []
      )
      .sort((a, b) => a.endsAt.localeCompare(b.endsAt)),
    queue: queue.map((job) => ({
      ...toQueuedJob(job),
      repair: job.targetLevel <= peakOf(rows, job.key),
    })),
  };
}

/**
 * Building and defense upgrades share the station's build slots. Call under the station lock so
 * two starts cannot both take the last slot.
 */
async function assertFreeBuildSlot(
  tx: QueryDb,
  stationId: string,
  modifiers: ResearchModifiers,
  now: Date
): Promise<void> {
  const running = countRunningUpgrades(await listStationBuildings(tx, stationId), now);
  if (running >= modifiers.buildSlots) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `No free build slot (${running}/${modifiers.buildSlots})`
    );
  }
}

/** Level each building reaches once its running upgrade and the given jobs are done. */
export function plannedLevels(
  rows: { buildingKey: string; level: number; upgradeEndsAt: Date | null }[],
  jobs: { key: string; targetLevel: number }[]
) {
  const levels = new Map(
    rows.map((row) => [row.buildingKey, row.level + (row.upgradeEndsAt ? 1 : 0)])
  );
  for (const job of jobs) levels.set(job.key, job.targetLevel);
  return levels;
}

export const asBuildingLevels = (levels: Map<string, number>) =>
  toBuildingLevels([...levels].map(([buildingKey, level]) => ({ buildingKey, level })));

/**
 * Re-checks the queue as a chain and starts waiting jobs while build slots are free. A job whose
 * level no longer follows (an earlier level was cancelled) or whose requirement fell away is
 * dropped with a refund, and so is everything that built on it. Jobs start at `at`, the moment
 * the slot freed (or when queued, if later), so an offline chain plays out the same as a watched
 * one.
 * Call under the station lock.
 */
export async function advanceStationQueue(
  tx: Tx,
  station: { id: string; userId: string },
  at: Date
): Promise<{ started: string[]; dropped: QueueJobDroppedEvent[] }> {
  const jobs = await listStationQueue(tx, station.id);
  if (jobs.length === 0) return { started: [], dropped: [] };
  const [rows, research, modifiers] = await Promise.all([
    listStationBuildings(tx, station.id),
    getResearchLevels(tx, station.userId),
    getStationResearchModifiers(tx, station.id),
  ]);

  const { valid, dropped } = await dropBrokenStationJobs(tx, station.id, jobs, rows, research, at);
  const started = await startWaitingStationJobs(
    tx,
    station.id,
    valid,
    rows,
    research,
    modifiers,
    at
  );
  return { started, dropped };
}

interface ValidStationJob {
  job: QueuedJobRow;
  rules: UpgradeRules;
}

/** Drops, with a refund, each job whose level no longer follows or whose requirement fell away. */
async function dropBrokenStationJobs(
  tx: Tx,
  stationId: string,
  jobs: QueuedJobRow[],
  rows: StationBuildingRow[],
  research: ResearchLevels,
  at: Date
): Promise<{ valid: ValidStationJob[]; dropped: QueueJobDroppedEvent[] }> {
  const planned = plannedLevels(rows, []);
  const valid: ValidStationJob[] = [];
  const dropped: QueueJobDroppedEvent[] = [];
  for (const job of jobs) {
    const rules = upgradeRules(job.kind, job.key);
    const follows =
      rules !== null &&
      job.targetLevel === (planned.get(job.key) ?? rules.startingLevel) + 1 &&
      job.targetLevel <= rules.maxLevel &&
      rules.blockers(job.targetLevel, research, asBuildingLevels(planned), peakOf(rows, job.key))
        .length === 0;
    if (rules && follows) {
      planned.set(job.key, job.targetLevel);
      valid.push({ job, rules });
      continue;
    }
    await deleteQueuedJob(tx, job.id);
    const refunded = await creditStationResources(tx, stationId, toResourceMap(job.paidCost));
    dropped.push(queueJobDropped(job, at, refunded));
  }
  return { valid, dropped };
}

/** Starts valid jobs while build slots are free; returns the started job ids. */
async function startWaitingStationJobs(
  tx: Tx,
  stationId: string,
  valid: ValidStationJob[],
  rows: StationBuildingRow[],
  research: ResearchLevels,
  modifiers: Pick<ResearchModifiers, 'buildSlots' | 'constructionBonus'>,
  at: Date
): Promise<string[]> {
  const byKey = new Map(rows.map((row) => [row.buildingKey, row]));
  const built = toBuildingLevels(rows);
  const busy = new Set(rows.filter((row) => row.upgradeEndsAt).map((row) => row.buildingKey));
  let free = modifiers.buildSlots - countRunningUpgrades(rows, at);
  const started: string[] = [];
  for (const { job, rules } of valid) {
    if (free <= 0) break;
    // Later levels wait for the running one; a job waits for a requirement still in the queue.
    const row = byKey.get(job.key);
    if (busy.has(job.key) || job.targetLevel !== (row?.level ?? rules.startingLevel) + 1) continue;
    const peak = peakLevelOf(row);
    if (rules.blockers(job.targetLevel, research, built, peak).length > 0) continue;

    // Never before it was paid: a level queued after the slot freed starts when it was queued.
    const startAt = new Date(Math.max(at.getTime(), job.createdAt.getTime()));
    const baseEndsAt = new Date(
      startAt.getTime() + rules.buildSeconds(job.targetLevel, peak) * 1000
    );
    const upgradeEndsAt = applyConstructionSpeed(
      modifiers.constructionBonus,
      built.core ?? 1,
      baseEndsAt,
      startAt
    );
    // A defense row is created on its first upgrade; it takes the job's id.
    const target =
      row ??
      (await insertStationBuildingIfMissing(tx, {
        id: job.id,
        stationId,
        buildingKey: job.key,
        level: rules.startingLevel,
        createdAt: startAt,
        updatedAt: startAt,
      })) ??
      (await findStationBuildingByKeyForUpdate(tx, stationId, job.key));
    if (!target) continue;
    await updateStationBuilding(tx, target.id, {
      upgradeEndsAt,
      upgradePaidCost: job.paidCost,
      updatedAt: startAt,
    });
    await deleteQueuedJob(tx, job.id);
    busy.add(job.key);
    free -= 1;
    started.push(job.id);
  }
  return started;
}

/** After commit: push the new stock and log queued jobs the change dropped. */
const afterCommit = async (
  tx: QueryDb,
  userId: string,
  stationId: string,
  dropped: QueueJobDroppedEvent[]
) => {
  const rows = await listStationResources(tx, stationId);
  return async () => {
    publishUserEvent(userId, 'resources_updated', {
      stationId,
      resources: Object.fromEntries(rows.map((row) => [row.resourceKey, row.amount])),
    });
    await recordLogbookEvents(dropped);
  };
};

/**
 * Pays the next level of a building or defense and queues it; it starts right away when a slot
 * is free. Without `queue` (bots, direct starts) it must start now or nothing is paid.
 */
export async function queueStationUpgrade(
  stationId: string,
  userId: string,
  kind: StationJobKind,
  key: string,
  context: GameExecutionContext,
  queue: boolean
): Promise<void> {
  const rules = upgradeRules(kind, key);
  if (!rules) throw new AppError(ErrorCode.NOT_FOUND, `${kind} ${key} not found`);

  const publish = await getDb().transaction(async (tx) => {
    const station = await findOwnedStationForUpdate(tx, stationId, userId);
    if (!station) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
    const [rows, jobs, research, modifiers] = await Promise.all([
      listStationBuildings(tx, stationId),
      listStationQueue(tx, stationId),
      getResearchLevels(tx, userId),
      getStationResearchModifiers(tx, stationId),
    ]);

    if (!queue) {
      if (rows.some((row) => row.buildingKey === key && row.upgradeEndsAt)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, `${rules.label} is already upgrading`);
      }
      await assertFreeBuildSlot(tx, stationId, modifiers, context.now);
    }
    // A queued job may rely on earlier jobs of this queue; a direct start only on what is built.
    const planned = plannedLevels(rows, queue ? jobs : []);
    const targetLevel = (planned.get(key) ?? rules.startingLevel) + 1;
    if (targetLevel > rules.maxLevel) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, `${rules.label} is already at max level`);
    }
    const peak = peakOf(rows, key);
    const blockers = rules.blockers(
      targetLevel,
      research,
      queue ? asBuildingLevels(planned) : toBuildingLevels(rows),
      peak
    );
    if (blockers.length > 0) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, describeBlockers(blockers));
    }

    const costs = rules.cost(targetLevel, modifiers, peak);
    const costMap = toResourceMap(costs);
    const short = await payStationCosts(tx, stationId, costMap);
    if (short) {
      throw new AppError(
        ErrorCode.VALIDATION_ERROR,
        `Insufficient ${short.resourceKey}: need ${costMap[short.resourceKey]}, have ${short.have}`
      );
    }

    const jobId = context.nextId('queued-job');
    await insertQueuedJob(tx, {
      id: jobId,
      userId,
      stationId,
      kind,
      key,
      targetLevel,
      paidCost: costs,
      createdAt: context.now,
    });
    const { started, dropped } = await advanceStationQueue(tx, station, context.now);
    if (!queue && !started.includes(jobId)) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'No free build slot');
    }
    // Only waiting jobs fill the queue; one that starts at once always fits.
    if (!started.includes(jobId) && jobs.length >= QUEUE_LIMIT) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, `Queue is full (${QUEUE_LIMIT} jobs)`);
    }
    return afterCommit(tx, userId, stationId, dropped);
  });
  await publish();
}

/**
 * Removes a waiting job and refunds what it paid as far as storage allows; jobs that built on it
 * are dropped too.
 */
export async function removeQueuedStationJob(
  stationId: string,
  userId: string,
  jobId: string,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<void> {
  const publish = await getDb().transaction(async (tx) => {
    const station = await findOwnedStationForUpdate(tx, stationId, userId);
    if (!station) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
    const job = (await listStationQueue(tx, stationId)).find((row) => row.id === jobId);
    if (!job) throw new AppError(ErrorCode.NOT_FOUND, 'Queued job not found');
    await deleteQueuedJob(tx, job.id);
    await creditStationResources(tx, stationId, toResourceMap(job.paidCost));
    const { dropped } = await advanceStationQueue(tx, station, context.now);
    return afterCommit(tx, userId, stationId, dropped);
  });
  await publish();
}

/**
 * Stops an upgrade that is not due yet and refunds what it cost as far as storage allows. Queued
 * levels that built on it are dropped with a refund; the freed slot goes to the next job.
 * Completion only claims due upgrades, so a cancel and a completion cannot both succeed.
 */
export async function cancelStationUpgrade(
  stationId: string,
  userId: string,
  key: string,
  context: GameExecutionContext
): Promise<void> {
  const publish = await getDb().transaction(async (tx) => {
    const station = await findOwnedStationForUpdate(tx, stationId, userId);
    if (!station) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
    const row = await findStationBuildingByKeyForUpdate(tx, stationId, key);
    if (!row?.upgradeEndsAt || row.upgradeEndsAt <= context.now) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'No running upgrade to cancel');
    }
    const dropped = await dropStationUpgrade(
      tx,
      station,
      { id: row.id, paidCost: required(row.upgradePaidCost, 'upgrade paid cost') },
      context.now
    );
    return afterCommit(tx, userId, stationId, dropped);
  });
  await publish();
}

/**
 * Clears a running upgrade and refunds what it cost as far as storage allows. Queued levels that
 * built on it are dropped with a refund; the freed slot goes to the next job.
 * Call under the station lock.
 */
export async function dropStationUpgrade(
  tx: Tx,
  station: { id: string; userId: string },
  upgrade: { id: string; paidCost: BuildingUpgradeCost[] },
  at: Date
): Promise<QueueJobDroppedEvent[]> {
  await updateStationBuilding(tx, upgrade.id, {
    upgradeEndsAt: null,
    upgradePaidCost: null,
    updatedAt: at,
  });
  await creditStationResources(tx, station.id, toResourceMap(upgrade.paidCost));
  return (await advanceStationQueue(tx, station, at)).dropped;
}
