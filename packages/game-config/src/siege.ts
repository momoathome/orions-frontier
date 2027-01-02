import {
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
  TOUGHNESS_BASE: 12,
  TOUGHNESS_GROWTH: 1.2,
  /** Share of the current level's toughness that leftover damage heals per hour. */
  HEAL_SHARE_PER_HOUR: 0.1,
  /** Cost of a level the station had before; it takes the full time. */
  REPAIR_FACTOR: 0.5,
  /** Share of the surviving bombers Point Defense shoots down before they hit, rounded up. */
  POINT_DEFENSE_SHARE: 0.25,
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

/** Bombers that Point Defense shoots down; it needs a defense upgrade above 0 to fire. */
export const pointDefenseKills = (
  survivingBombers: number,
  share: number,
  highestDefenseLevel: number
): number => (highestDefenseLevel > 0 ? Math.ceil(survivingBombers * share) : 0);

/**
 * Damage takes levels off the top until it is used up or every level is gone. One building, or the
 * four defense upgrades as one target that share the leftover. Only the Core of a station that was
 * unprotected before the hit can lose its first level too: that destroys the station.
 */
export function applySiegeDamage(
  target: BuildingKey | 'station_defense',
  levels: Levels,
  /** What is left of earlier hits plus this one. */
  damage: number,
  coreProtected = true
): { levels: Levels; leftover: number; destroyed: boolean } {
  const canDestroy = target === 'core' && !coreProtected;
  const keys: readonly SiegeKey[] = target === 'station_defense' ? defenseUpgradeKeys : [target];
  const after: Levels = Object.fromEntries(keys.map((key) => [key, levels[key] ?? floorOf(key)]));
  let left = damage;
  for (;;) {
    const key = highestOf(keys, after);
    const level = after[key] ?? 0;
    const atFloor = level <= floorOf(key);
    if (atFloor && !canDestroy) return { levels: after, leftover: 0, destroyed: false };
    const toughness = levelToughness(level);
    if (left < toughness) return { levels: after, leftover: left, destroyed: false };
    if (atFloor) return { levels: { ...after, [key]: 0 }, leftover: 0, destroyed: true };
    left -= toughness;
    after[key] = level - 1;
  }
}

/** Cost factor of a level: half up to the highest level the station ever had of it. */
export const repairFactor = (targetLevel: number, peakLevel: number): number =>
  targetLevel <= peakLevel ? SIEGE.REPAIR_FACTOR : 1;
