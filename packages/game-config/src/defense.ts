import { required } from '@orions-frontier/shared';
import type {
  DefenseUpgradeCost,
  DefenseUpgradeDefinition,
  DefenseUpgradeEffect,
  DefenseUpgradeKey,
} from '@orions-frontier/shared';
import { scaledUpgradeCosts, type UpgradeCostConfig } from './upgrade-cost.js';

export interface DefenseUpgradeSeedDefinition extends DefenseUpgradeDefinition {
  startingLevel: number;
}

export const defenseUpgrades: DefenseUpgradeSeedDefinition[] = [
  {
    key: 'armor_plating',
    name: 'Armor Plating',
    description: 'Adds reinforced armor segments that raise the station defense score.',
    image: '/assets/buildings/shield.webp',
    baseBuildTime: 75,
    maxLevel: 15,
    startingLevel: 0,
    requirements: {},
  },
  {
    key: 'guardian_cannon',
    name: 'Guardian Cannon',
    description: 'Installs a heavy station cannon for stronger static defense.',
    image: '/assets/buildings/Guardian.webp',
    baseBuildTime: 120,
    maxLevel: 12,
    startingLevel: 0,
    requirements: { research: { weapons: 2, shields: 1 }, buildings: { core: 5 } },
  },
  {
    key: 'defense_drones',
    name: 'Defense Drones',
    description: 'Deploys short-range patrol drones around the station perimeter.',
    image: '/assets/buildings/drones.webp',
    baseBuildTime: 90,
    maxLevel: 15,
    startingLevel: 0,
    requirements: { research: { weapons: 1 }, buildings: { core: 2 } },
  },
  {
    key: 'minefield',
    name: 'Minefield',
    description: 'Seeds proximity mines around the station approach lanes.',
    image: '/assets/buildings/minefield.webp',
    baseBuildTime: 105,
    maxLevel: 12,
    startingLevel: 0,
    requirements: { research: { weapons: 1, sensor_arrays: 1 }, buildings: { core: 3 } },
  },
];

export const getDefenseUpgrade = (key: DefenseUpgradeKey) =>
  required(
    defenseUpgrades.find((upgrade) => upgrade.key === key),
    `defense upgrade ${key}`
  );

const UPGRADE_COST_CONFIG: Record<DefenseUpgradeKey, UpgradeCostConfig> = {
  armor_plating: {
    factor: 1.34,
    resourceCosts: [
      { resourceKey: 'titanium', baseAmount: 130 },
      { resourceKey: 'carbon', baseAmount: 70 },
      { resourceKey: 'astatine', baseAmount: 8, unlocksAtLevel: 7 },
    ],
  },
  guardian_cannon: {
    factor: 1.4,
    resourceCosts: [
      { resourceKey: 'titanium', baseAmount: 170 },
      { resourceKey: 'hydrogenium', baseAmount: 50 },
      { resourceKey: 'kyber_crystal', baseAmount: 18, unlocksAtLevel: 6 },
      { resourceKey: 'astatine', baseAmount: 12, unlocksAtLevel: 8 },
    ],
  },
  defense_drones: {
    factor: 1.36,
    resourceCosts: [
      { resourceKey: 'carbon', baseAmount: 110 },
      { resourceKey: 'titanium', baseAmount: 90 },
      { resourceKey: 'hydrogenium', baseAmount: 35, unlocksAtLevel: 4 },
      // Already the dearest score per point, so Astatine takes over part of the Kyber.
      { resourceKey: 'kyber_crystal', baseAmount: 6, unlocksAtLevel: 8 },
      { resourceKey: 'astatine', baseAmount: 4, unlocksAtLevel: 10 },
    ],
  },
  minefield: {
    factor: 1.38,
    resourceCosts: [
      { resourceKey: 'carbon', baseAmount: 90 },
      { resourceKey: 'titanium', baseAmount: 120 },
      { resourceKey: 'hydrogenium', baseAmount: 30, unlocksAtLevel: 5 },
      { resourceKey: 'astatine', baseAmount: 8, unlocksAtLevel: 8 },
    ],
  },
};

export function calculateDefenseUpgradeCost(
  upgradeKey: DefenseUpgradeKey,
  targetLevel: number
): DefenseUpgradeCost[] {
  return scaledUpgradeCosts(UPGRADE_COST_CONFIG[upgradeKey], targetLevel);
}

export function calculateDefenseUpgradeBuildTime(
  upgradeKey: DefenseUpgradeKey,
  targetLevel: number
): number {
  return Math.round(getDefenseUpgrade(upgradeKey).baseBuildTime * Math.pow(1.4, targetLevel - 1));
}

/** Score of an upgrade's first level; each further level adds `DEFENSE_SCORE_GROWTH` times more. */
const BASE_DEFENSE_SCORE: Record<DefenseUpgradeKey, number> = {
  armor_plating: 6,
  guardian_cannon: 12,
  defense_drones: 5,
  minefield: 8,
};

/**
 * Growth of each level's score. Costs grow by 1.34–1.4 per level, so the price per point still
 * rises, but slowly enough that late levels stay worth building next to the ships of that phase.
 */
const DEFENSE_SCORE_GROWTH = 1.3;

export function calculateDefenseUpgradeEffect(
  upgradeKey: DefenseUpgradeKey,
  level: number
): DefenseUpgradeEffect[] {
  // Sum of the geometric series base × 1.3^0 … base × 1.3^(level−1).
  const value =
    (BASE_DEFENSE_SCORE[upgradeKey] * (DEFENSE_SCORE_GROWTH ** Math.max(0, level) - 1)) /
    (DEFENSE_SCORE_GROWTH - 1);
  return [{ type: 'defense_score', value: Math.round(value) }];
}
