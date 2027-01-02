import { buildingKeys, defenseUpgradeKeys, entriesOf } from '@orions-frontier/shared';
import type {
  AttackForecast,
  BombTarget,
  BuildingKey,
  CombatScouting,
  DefenseUpgradeKey,
  StationVisualProfile,
  StationVisualTier,
} from '@orions-frontier/shared';
import {
  applySiegeDamage,
  calculateDefenseUpgradeEffect,
  getBuilding,
  getDefenseUpgrade,
  integrityWaveDamage,
  levelToughness,
  researchModifiers,
  siegeDamage,
  type ResearchModifiers,
} from '@orions-frontier/game-config';
import { lootFromStock, resolveBattle } from './battle.js';
import { countBombers } from './fleet-selection.js';

/** Lowest and highest level a visual tier can stand for, see `levelVisualTier`. */
function tierLevels(tier: StationVisualTier, maxLevel: number): Range {
  const [min, max] = (
    [
      [0, 0],
      [1, 4],
      [5, 9],
      [10, maxLevel],
    ] as const
  )[tier];
  return { min, max };
}

interface Range {
  min: number;
  max: number;
}

/**
 * Estimate a target station's defense score from its public visual profile.
 *
 * Uses upper-bound tier estimates so neither bots nor players underestimate an opponent's
 * strength (GB-16: "known upper limits of the visual tiers").
 */
export function estimateDefenseScore(profile: StationVisualProfile): number {
  let total = 0;

  for (const [key, tier] of entriesOf(profile.defense)) {
    const { max } = tierLevels(tier, getDefenseUpgrade(key).maxLevel);
    const effect = calculateDefenseUpgradeEffect(key, max);
    total += effect.reduce((s, e) => s + e.value, 0);
  }

  return total;
}

/** A forecast of "high" still wins against this much more defense than the estimate. */
const HIGH_CHANCE_MARGIN = 1.4;

// known-limit: the defender's research is unseen and counts as none (a combat report's station
// defense already includes it), and the scanner misses docked ships; lift once the scanner shows them.
const UNSEEN_DEFENDER = { shipDefense: 1, stationDefense: 1 };

type LevelRanges = Partial<Record<BuildingKey | DefenseUpgradeKey, Range>>;
type Levels = Partial<Record<BuildingKey | DefenseUpgradeKey, number>>;

/** Every combination of levels within the ranges. */
const combinations = (ranges: LevelRanges): Levels[] =>
  entriesOf(ranges).reduce<Levels[]>(
    (all, [key, { min, max }]) =>
      all.flatMap((levels) =>
        Array.from({ length: max - min + 1 }, (_, i) => ({ ...levels, [key]: min + i }))
      ),
    [{}]
  );

const levelSum = (levels: Levels) =>
  Object.values(levels).reduce((sum: number, level) => sum + level, 0);

/** The defender's Damage Control is unseen, so the low end expects it and the high end does not. */
const DAMAGE_CONTROL = researchModifiers({ damage_control: 1 }).integrityDamageTaken;

/**
 * What the bombers do if the attack wins, over every level the scanned tiers allow. Nothing here
 * depends on the real levels, so the answer never reveals more than the map shows.
 */
export function forecastSiege(
  bombers: Range,
  target: BombTarget,
  profile: StationVisualProfile,
  siegeResearch: number
): NonNullable<AttackForecast['siege']> {
  const levelsOf = (key: BuildingKey) =>
    tierLevels(profile.modules[key], getBuilding(key).maxLevel);
  const hullAt = (end: keyof Range): Levels =>
    Object.fromEntries(buildingKeys.map((key) => [key, levelsOf(key)[end]]));
  const low = siegeResearch * DAMAGE_CONTROL;
  const direct = target === 'integrity';
  const integrityDamage = {
    min: integrityWaveDamage(bombers.min, hullAt('max'), low, direct),
    max: integrityWaveDamage(bombers.max, hullAt('min'), siegeResearch, direct),
  };
  if (direct) return { integrityDamage, levelsLost: null, bombersPerLevel: null };

  const ranges: LevelRanges =
    target === 'station_defense'
      ? Object.fromEntries(
          defenseUpgradeKeys.map((key) => [
            key,
            tierLevels(profile.defense[key], getDefenseUpgrade(key).maxLevel),
          ])
        )
      : { [target]: levelsOf(target) };
  const possible = combinations(ranges);
  const lostTo = (count: number, factor: number) =>
    possible.map(
      (levels) =>
        levelSum(levels) -
        levelSum(applySiegeDamage(target, levels, siegeDamage(count, factor)).levels)
    );
  const levelsLost = {
    min: Math.min(...lostTo(bombers.min, low)),
    max: Math.max(...lostTo(bombers.max, siegeResearch)),
  };
  // The highest level falls first; a building never falls below its first.
  const all = Object.values(ranges);
  const top = {
    min: Math.max(...all.map((range) => range.min)),
    max: Math.max(...all.map((range) => range.max)),
  };
  const lowestToLose = target === 'station_defense' ? 1 : 2;
  const needed = (level: number, factor: number) =>
    Math.ceil(levelToughness(level) / siegeDamage(1, factor));
  return {
    integrityDamage,
    levelsLost,
    bombersPerLevel:
      top.max < lowestToLose
        ? null
        : {
            min: needed(Math.max(top.min, lowestToLose), siegeResearch),
            max: needed(top.max, low),
          },
  };
}

/** Leading-digit step that holds the amount: 1,234 → 1,000–2,000, 450 → 400–500. */
export function lootRange(amount: number): { min: number; max: number } {
  const step = 10 ** (String(Math.floor(amount)).length - 1);
  const min = Math.floor(amount / step) * step;
  return { min, max: min + step };
}

interface ForecastGroup {
  key: string;
  amount: number;
  spacecraft: { attack: number; cargo: number };
}

/** "high" when the attack beats the expected defense by `HIGH_CHANCE_MARGIN`. */
function winChance(battle: ReturnType<typeof resolveBattle>): AttackForecast['winChance'] {
  if (battle.winner === 'defender') return 'low';
  return battle.attackerPower > battle.defenderPower * HIGH_CHANCE_MARGIN ? 'high' : 'medium';
}

/**
 * The battle and plunder rules run against what the scanner shows: the upper estimate of the
 * station defense and the target's current stock. The target keeps producing and may be raided
 * by others before arrival, so the loot is only a range.
 */
export function forecastAttack(
  groups: readonly ForecastGroup[],
  targetProfile: StationVisualProfile,
  attackerResearch: Pick<ResearchModifiers, 'attack' | 'cargo'>,
  targetStock: {
    resources: readonly { resourceKey: string; amount: number }[];
    protectedAmount: number;
  }
): AttackForecast & { survivingBombers: number } {
  const battle = resolveBattle(
    groups,
    [],
    estimateDefenseScore(targetProfile),
    attackerResearch,
    UNSEEN_DEFENDER
  );
  if (battle.winner === 'defender') {
    return { winChance: 'low', loot: {}, basis: 'scanner', siege: null, survivingBombers: 0 };
  }
  const survivingBombers = countBombers(
    Object.fromEntries(
      groups.map(({ key, amount }) => [key, amount - (battle.attackerLosses.get(key) ?? 0)])
    )
  );

  const cargoCapacity = Math.floor(
    groups.reduce(
      (sum, group) =>
        sum +
        (group.amount - (battle.attackerLosses.get(group.key) ?? 0)) *
          group.spacecraft.cargo *
          attackerResearch.cargo,
      0
    )
  );
  const resources = [...targetStock.resources].sort((a, b) =>
    a.resourceKey < b.resourceKey ? -1 : a.resourceKey > b.resourceKey ? 1 : 0
  );
  const loot = lootFromStock(resources, targetStock.protectedAmount, cargoCapacity);
  return {
    winChance: winChance(battle),
    loot: Object.fromEntries(Object.entries(loot).map(([key, amount]) => [key, lootRange(amount)])),
    basis: 'scanner',
    siege: null,
    survivingBombers,
  };
}

/**
 * Outside the scanner: the defense and docked ships the last surviving wave saw. The stock is
 * unseen, so there is no loot estimate; the target may have built up since.
 */
export function forecastFromScouting(
  groups: readonly ForecastGroup[],
  scouting: CombatScouting,
  attackerResearch: Pick<ResearchModifiers, 'attack'>
): AttackForecast {
  const docked = Object.entries(scouting.dockedShips).map(([key, amount]) => ({
    id: key,
    spacecraftKey: key,
    amount,
    lockedAmount: 0,
  }));
  const battle = resolveBattle(
    groups,
    docked,
    scouting.stationDefense,
    attackerResearch,
    UNSEEN_DEFENDER
  );
  return { winChance: winChance(battle), loot: {}, basis: 'last_report', siege: null };
}
