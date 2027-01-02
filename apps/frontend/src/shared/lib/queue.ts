import {
  getBuilding,
  getDefenseUpgrade,
  getResearchDefinition,
} from '@orions-frontier/game-config';
import { buildingKeys, defenseUpgradeKeys, isOneOf } from '@orions-frontier/shared';

/** A job in a slot now; times are timestamps in milliseconds. */
export interface RunningItem {
  id: string;
  name: string;
  /** "Lv. 3" or "×5". */
  tag: string;
  startedAt: number;
  endsAt: number;
}

/** A waiting job; the times are estimates and missing while the job cannot be placed. */
export interface QueueItem {
  id: string;
  name: string;
  tag: string;
  /** Why it cannot run now. */
  note?: string;
  durationSeconds?: number;
  endsAt?: number;
}

export const queuedJobName = (job: { kind: string; key: string }): string => {
  if (job.kind === 'research') return getResearchDefinition(job.key)?.name ?? job.key;
  if (isOneOf(buildingKeys, job.key)) return getBuilding(job.key).name;
  return isOneOf(defenseUpgradeKeys, job.key) ? getDefenseUpgrade(job.key).name : job.key;
};

/** 0–100 between start and end. */
export const progressPercent = (startedAt: number, endsAt: number, now: number): number =>
  endsAt > startedAt
    ? Math.min(100, Math.max(0, ((now - startedAt) / (endsAt - startedAt)) * 100))
    : 0;
