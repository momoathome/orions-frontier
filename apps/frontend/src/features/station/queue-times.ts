import {
  calculateBuildingBuildTime,
  calculateConstructionSpeedBonus,
  calculateDefenseUpgradeBuildTime,
  durationFactor,
  getDefenseUpgrade,
  SIEGE,
  requirementBlockers,
} from '@orions-frontier/game-config';
import {
  buildingKeys,
  defenseUpgradeKeys,
  isOneOf,
  type BuildingLevels,
  type BuildSlots,
  type ResearchLevels,
} from '@orions-frontier/shared';

/** Estimated run of a waiting job; `endsAt` is a timestamp in milliseconds. */
export interface JobTime {
  durationSeconds: number;
  endsAt: number;
}

interface StationQueueInput {
  slots: number;
  /** Upgrades in a slot now. */
  running: { key: string; endsAt: number }[];
  queue: BuildSlots['queue'];
  /** Current building levels; a running upgrade has not raised them yet. */
  buildings: BuildingLevels;
  research: ResearchLevels;
  constructionBonus: number;
}

/**
 * When each waiting building or defense job ends if nothing changes, by the server's rules: in
 * queue order as build slots free up, one level per upgrade at a time, a first defense level only
 * once its requirements are built, and the Core speeding up whatever starts after it.
 */
export function estimateStationQueueTimes(
  input: StationQueueInput,
  now: number
): Map<string, JobTime> {
  const buildings: BuildingLevels = { ...input.buildings };
  const running = input.running.map((entry) => ({ ...entry, endsAt: Math.max(now, entry.endsAt) }));
  const times = new Map<string, JobTime>();
  let waiting = [...input.queue];
  let at = now;
  while (waiting.length > 0) {
    // A later level of an upgrade waits for every earlier one, started or not.
    const ahead = new Set(running.map((entry) => entry.key));
    for (const job of waiting) {
      if (ahead.has(job.key)) continue;
      ahead.add(job.key);
      if (running.length >= input.slots) continue;
      const seconds = buildSeconds(job, input.research, buildings);
      if (seconds === null) continue;
      const factor = durationFactor(
        calculateConstructionSpeedBonus(buildings.core ?? 1) + input.constructionBonus
      );
      const durationSeconds = seconds * factor * (job.repair ? SIEGE.REPAIR_FACTOR : 1);
      const endsAt = at + durationSeconds * 1_000;
      times.set(job.id, { durationSeconds, endsAt });
      running.push({ key: job.key, endsAt });
    }
    waiting = waiting.filter((job) => !times.has(job.id));
    running.sort((a, b) => a.endsAt - b.endsAt);
    const next = running.shift();
    if (!next) break;
    at = next.endsAt;
    if (isOneOf(buildingKeys, next.key)) buildings[next.key] = (buildings[next.key] ?? 0) + 1;
  }
  return times;
}

/** Base build time of the job, or null while it cannot start. */
function buildSeconds(
  job: BuildSlots['queue'][number],
  research: ResearchLevels,
  buildings: BuildingLevels
): number | null {
  if (isOneOf(buildingKeys, job.key)) return calculateBuildingBuildTime(job.key, job.targetLevel);
  if (!isOneOf(defenseUpgradeKeys, job.key)) return null;
  const definition = getDefenseUpgrade(job.key);
  if (
    !job.repair &&
    job.targetLevel === definition.startingLevel + 1 &&
    requirementBlockers(definition.requirements, research, buildings).length > 0
  ) {
    return null;
  }
  return calculateDefenseUpgradeBuildTime(job.key, job.targetLevel);
}
