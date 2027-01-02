import {
  buildingKeys,
  defenseUpgradeKeys,
  isOneOf,
  type BuildingKey,
  type DefenseUpgradeKey,
} from '@orions-frontier/shared';
import { getDefenseUpgrade } from './defense.js';

/** What surviving bombers do to a station; one place for battle, forecast, guide and bots. */
export const SIEGE = {
  /** Damage of one surviving bomber, before research. */
  BOMBER_DAMAGE: 10,
  /** A level withstands BASE × GROWTH^(level − 1). */
  TOUGHNESS_BASE: 20,
  TOUGHNESS_GROWTH: 1.12,
  /** Share of the current level's toughness that leftover damage heals per hour. */
  HEAL_SHARE_PER_HOUR: 0.1,
  /** The most one wave takes off the integrity is BRACE_BASE − average level, within the limits. */
  BRACE_BASE: 40,
  BRACE_MIN: 20,
  BRACE_MAX: 35,
  /** A hit on a building or the defense also costs this share of a direct hit on the integrity. */
  SIDE_HIT_SHARE: 0.5,
  /** Cost and time of a level the station had before. */
  REPAIR_FACTOR: 0.5,
} as const;

const HOUR_MS = 3_600_000;
/** Buildings never fall below their free first level. */
const BUILDING_FLOOR = 1;

type SiegeKey = BuildingKey | DefenseUpgradeKey;
type Levels = Partial<Record<SiegeKey, number>>;

/** Damage one level withstands; the same for every building and defense upgrade, 0 without one. */
export const levelToughness = (level: number): number =>
  level <= 0 ? 0 : Math.round(SIEGE.TOUGHNESS_BASE * SIEGE.TOUGHNESS_GROWTH ** (level - 1));

/** `factor` is the attacker's Siege Doctrine times the defender's Damage Control. */
export const siegeDamage = (survivingBombers: number, factor = 1): number =>
  Math.round(survivingBombers * SIEGE.BOMBER_DAMAGE * factor * 100) / 100;

const buildingLevels = (levels: Levels) =>
  buildingKeys.map((key) => Math.max(BUILDING_FLOOR, levels[key] ?? 0));

/** Toughness of all buildings together; leftover damage does not count. */
export const stationHull = (levels: Levels): number =>
  buildingLevels(levels).reduce((sum, level) => sum + levelToughness(level), 0);

/** The most integrity one wave can take, before research. */
export function stationBrace(levels: Levels): number {
  const all = buildingLevels(levels);
  const average = all.reduce((sum, level) => sum + level, 0) / all.length;
  return Math.min(SIEGE.BRACE_MAX, Math.max(SIEGE.BRACE_MIN, SIEGE.BRACE_BASE - average));
}

/**
 * Integrity a won wave costs, by the building levels before the hit. `direct`: the bombers aimed at
 * the integrity itself, not at a building or the defense.
 */
export function integrityWaveDamage(
  survivingBombers: number,
  levels: Levels,
  factor = 1,
  direct = true
): number {
  if (survivingBombers <= 0) return 0;
  const share = ((survivingBombers * SIEGE.BOMBER_DAMAGE) / stationHull(levels)) * 100;
  const full = Math.max(1, Math.round(Math.min(stationBrace(levels), share) * factor));
  return direct ? full : Math.max(1, Math.round(full * SIEGE.SIDE_HIT_SHARE));
}

/** Leftover damage after healing; `level` is the building's, or the highest defense upgrade's. */
export function currentDamage(
  stored: number,
  damagedAt: Date | null,
  now: Date,
  level: number
): number {
  if (stored <= 0 || !damagedAt) return 0;
  const hours = Math.max(0, now.getTime() - damagedAt.getTime()) / HOUR_MS;
  return Math.max(0, stored - hours * levelToughness(level) * SIEGE.HEAL_SHARE_PER_HOUR);
}

const floorOf = (key: SiegeKey) =>
  isOneOf(defenseUpgradeKeys, key) ? getDefenseUpgrade(key).startingLevel : BUILDING_FLOOR;

/** The upgrade that loses the next level: the highest, in key order on a tie. */
const highestOf = (keys: readonly SiegeKey[], levels: Levels) =>
  keys.reduce((best, key) => ((levels[key] ?? 0) > (levels[best] ?? 0) ? key : best));

/**
 * Damage takes levels off the top until it is used up or every level is gone. One building, or the
 * four defense upgrades as one target that share the leftover.
 */
export function applySiegeDamage(
  target: BuildingKey | 'station_defense',
  levels: Levels,
  /** What is left of earlier hits plus this one. */
  damage: number
): { levels: Levels; leftover: number } {
  const keys: readonly SiegeKey[] = target === 'station_defense' ? defenseUpgradeKeys : [target];
  const after: Levels = Object.fromEntries(keys.map((key) => [key, levels[key] ?? floorOf(key)]));
  let left = damage;
  for (;;) {
    const key = highestOf(keys, after);
    const level = after[key] ?? 0;
    if (level <= floorOf(key)) return { levels: after, leftover: 0 };
    const toughness = levelToughness(level);
    if (left < toughness) return { levels: after, leftover: left };
    left -= toughness;
    after[key] = level - 1;
  }
}

/** Cost and time factor of a level: half up to the highest level the station ever had of it. */
export const repairFactor = (targetLevel: number, peakLevel: number): number =>
  targetLevel <= peakLevel ? SIEGE.REPAIR_FACTOR : 1;
