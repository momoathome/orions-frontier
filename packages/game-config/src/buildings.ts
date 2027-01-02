import { required } from '@orions-frontier/shared';
import { LAB_SPEED_PER_LEVEL } from './research.js';
import { applyBuildingCostDiscount } from './research-effects.js';
import { scaledUpgradeCosts, type UpgradeCostConfig } from './upgrade-cost.js';
import type {
  BuildingKey,
  BuildingEffectType,
  BuildingUpgradeCost,
  BuildingEffect,
  CrewBuilding,
} from '@orions-frontier/shared';

// Seed Definition

export interface BuildingSeedDefinition {
  key: BuildingKey;
  name: string;
  description: string;
  image: string | null;
  /** Seconds for level 1; long enough that a busy queue, not only resources, sets the pace. */
  baseBuildTime: number;
  maxLevel: number;
  effectType: BuildingEffectType;
}

export const buildings: BuildingSeedDefinition[] = [
  {
    key: 'core',
    name: 'Core',
    description:
      'The heart of your station. Each level speeds up building and defense upgrades by 2%.',
    image: '/assets/buildings/core.webp',
    baseBuildTime: 360,
    maxLevel: 20,
    effectType: 'construction_speed',
  },
  {
    key: 'shipyard',
    name: 'Shipyard',
    description:
      'Constructs spacecraft. Higher levels unlock ship classes and build faster; Parallel Shipyards adds production slots.',
    image: '/assets/buildings/shipyard.webp',
    baseBuildTime: 540,
    maxLevel: 20,
    effectType: 'spacecraft_production_bonus',
  },
  {
    key: 'warehouse',
    name: 'Warehouse',
    description: 'Expands resource storage capacity and protects stored goods from raids.',
    image: '/assets/buildings/warehouse.webp',
    baseBuildTime: 270,
    maxLevel: 20,
    effectType: 'storage_capacity',
  },
  {
    key: 'scanner',
    name: 'Scanner',
    description:
      'Extends the circular detection range around this station for asteroids, wreckage and hostile vessels.',
    image: '/assets/buildings/scanner.webp',
    baseBuildTime: 360,
    maxLevel: 20,
    effectType: 'scanner_range',
  },
  {
    key: 'dock',
    name: 'Dock',
    description:
      'Houses the crews of miners, salvagers, freighters and Settlers. Warships need the Hangar.',
    // known-limit: cut from the login picture (pages/hangar.webp); replace it with the Dock's own art.
    image: '/assets/buildings/dock.webp',
    baseBuildTime: 720,
    maxLevel: 20,
    effectType: 'dock_capacity',
  },
  {
    key: 'hangar',
    name: 'Hangar',
    description: 'Houses the crews of fighters and bombers. Civilian ships need the Dock.',
    image: '/assets/buildings/hangar.webp',
    baseBuildTime: 720,
    maxLevel: 20,
    effectType: 'hangar_capacity',
  },
  {
    key: 'laboratory',
    name: 'Laboratory',
    description:
      'Opens research tiers and speeds up research. From level 8, each Laboratory beyond your best adds a research slot.',
    image: '/assets/buildings/laboratory.webp',
    baseBuildTime: 540,
    maxLevel: 20,
    effectType: 'research_speed',
  },
];

export const getBuilding = (key: BuildingKey) =>
  required(
    buildings.find((building) => building.key === key),
    `building ${key}`
  );

// Upgrade Cost Config

/** Kyber and Astatine grow slower than the base costs, so the sector can carry them. */
const RARE_GROWTH = 1.4;
// Base growth 0.025 below the first cut: levels 1–8 stay close, level 12 costs ~13 % less.

/** Dock and Hangar cost the same. */
const CREW_BUILDING_COST: UpgradeCostConfig = {
  factor: 1.525,
  rareFactor: RARE_GROWTH,
  resourceCosts: [
    { resourceKey: 'carbon', baseAmount: 220 },
    { resourceKey: 'titanium', baseAmount: 300 },
    { resourceKey: 'hydrogenium', baseAmount: 60, unlocksAtLevel: 4 },
    { resourceKey: 'kyber_crystal', baseAmount: 40, unlocksAtLevel: 6 },
    { resourceKey: 'astatine', baseAmount: 15, unlocksAtLevel: 11 },
  ],
};

const UPGRADE_COST_CONFIG: Record<BuildingKey, UpgradeCostConfig> = {
  core: {
    factor: 1.575,
    rareFactor: RARE_GROWTH,
    resourceCosts: [
      { resourceKey: 'carbon', baseAmount: 300 },
      { resourceKey: 'titanium', baseAmount: 200 },
      { resourceKey: 'hydrogenium', baseAmount: 80, unlocksAtLevel: 5 },
      { resourceKey: 'kyber_crystal', baseAmount: 40, unlocksAtLevel: 8 },
      { resourceKey: 'astatine', baseAmount: 20, unlocksAtLevel: 11 },
    ],
  },
  shipyard: {
    factor: 1.475,
    rareFactor: RARE_GROWTH,
    resourceCosts: [
      { resourceKey: 'carbon', baseAmount: 240 },
      { resourceKey: 'titanium', baseAmount: 160 },
      { resourceKey: 'hydrogenium', baseAmount: 80, unlocksAtLevel: 5 },
      { resourceKey: 'kyber_crystal', baseAmount: 30, unlocksAtLevel: 8 },
      { resourceKey: 'astatine', baseAmount: 15, unlocksAtLevel: 12 },
    ],
  },
  warehouse: {
    factor: 1.425,
    rareFactor: RARE_GROWTH,
    resourceCosts: [
      { resourceKey: 'carbon', baseAmount: 160 },
      { resourceKey: 'titanium', baseAmount: 120 },
      { resourceKey: 'hydrogenium', baseAmount: 60, unlocksAtLevel: 7 },
      { resourceKey: 'kyber_crystal', baseAmount: 20, unlocksAtLevel: 9 },
      { resourceKey: 'astatine', baseAmount: 10, unlocksAtLevel: 12 },
    ],
  },
  scanner: {
    factor: 1.475,
    rareFactor: RARE_GROWTH,
    resourceCosts: [
      { resourceKey: 'carbon', baseAmount: 180 },
      { resourceKey: 'titanium', baseAmount: 140 },
      { resourceKey: 'hydrogenium', baseAmount: 60, unlocksAtLevel: 6 },
      { resourceKey: 'kyber_crystal', baseAmount: 20, unlocksAtLevel: 9 },
      { resourceKey: 'astatine', baseAmount: 10, unlocksAtLevel: 13 },
    ],
  },
  dock: CREW_BUILDING_COST,
  hangar: CREW_BUILDING_COST,
  laboratory: {
    factor: 1.475,
    rareFactor: RARE_GROWTH,
    resourceCosts: [
      // Kyber from level 6, a little after Spectral Analysis; Astatine after Deep Spectral Analysis.
      { resourceKey: 'carbon', baseAmount: 200 },
      { resourceKey: 'titanium', baseAmount: 150 },
      { resourceKey: 'hydrogenium', baseAmount: 90, unlocksAtLevel: 2 },
      { resourceKey: 'kyber_crystal', baseAmount: 30, unlocksAtLevel: 6 },
      { resourceKey: 'astatine', baseAmount: 15, unlocksAtLevel: 11 },
    ],
  },
};

/**
 * Calculates the resource costs required to upgrade a building to targetLevel.
 * targetLevel must be >= 2 (upgrading from level targetLevel-1 to targetLevel).
 */
export function calculateBuildingUpgradeCost(
  buildingKey: BuildingKey,
  targetLevel: number
): BuildingUpgradeCost[] {
  return scaledUpgradeCosts(UPGRADE_COST_CONFIG[buildingKey], targetLevel);
}

/** What the player pays: the upgrade cost after the Nanite Assembly factor (research `buildingCost`). */
export const discountedBuildingUpgradeCost = (
  buildingKey: BuildingKey,
  targetLevel: number,
  costFactor: number
): BuildingUpgradeCost[] =>
  applyBuildingCostDiscount(calculateBuildingUpgradeCost(buildingKey, targetLevel), costFactor);

// Build Time Calculation

/**
 * Returns the build time in seconds for upgrading to targetLevel, before Core and research speed-ups.
 * Scales exponentially from baseBuildTime: buildTime = base * 1.45^(targetLevel-1)
 */
export function calculateBuildingBuildTime(buildingKey: BuildingKey, targetLevel: number): number {
  const def = buildings.find((b) => b.key === buildingKey);
  if (!def) return 60;
  return Math.round(def.baseBuildTime * Math.pow(1.45, targetLevel - 1));
}

// Effect Calculation

/**
 * Calculates explicit building effects for a given level.
 * All effects are deterministic — no generic modifier engine.
 */
export function calculateBuildingEffect(buildingKey: BuildingKey, level: number): BuildingEffect[] {
  switch (buildingKey) {
    case 'core':
      return [{ type: 'construction_speed', value: calculateConstructionSpeedBonus(level) }];

    case 'shipyard':
      return [{ type: 'spacecraft_production_bonus', value: calculateShipyardBuildBonus(level) }];

    case 'warehouse':
      return [
        { type: 'storage_capacity', value: calculateStorageCapacity(level) },
        { type: 'protected_storage', value: calculateProtectedStorage(level) },
      ];

    case 'scanner':
      return [{ type: 'scanner_range', value: calculateScannerRange(level) }];

    case 'dock':
      return [{ type: 'dock_capacity', value: calculateCrewCapacity('dock', level) }];

    case 'hangar':
      return [{ type: 'hangar_capacity', value: calculateCrewCapacity('hangar', level) }];

    case 'laboratory':
      return [{ type: 'research_speed', value: (Math.max(1, level) - 1) * LAB_SPEED_PER_LEVEL }];
  }
}

/** Percent the Core takes off building and defense upgrade times; level 1 is the baseline. */
export const calculateConstructionSpeedBonus = (coreLevel: number): number =>
  Math.max(0, coreLevel - 1) * 2;

/**
 * +500 up to level 5, then +200: the scanner identifies, it does not gate sight, so late levels
 * grow to 6,000 at level 20, inside one sector (8,000 wide), instead of far past it.
 */
export const calculateScannerRange = (level: number): number =>
  level <= 0 ? 0 : 1_000 + Math.min(level - 1, 4) * 500 + Math.max(level - 5, 0) * 200;

/** Percent the Shipyard takes off ship build times. */
export const calculateShipyardBuildBonus = (shipyardLevel: number): number => shipyardLevel * 3;

/**
 * Per resource. Grows with upgrade costs so the next upgrade always fits and storage lasts overnight.
 * `factor` is the owner's Hardened Storage research.
 */
export const calculateStorageCapacity = (warehouseLevel: number, factor = 1): number =>
  Math.round((5000 * 1.45 ** (warehouseLevel - 1) * factor) / 100) * 100;

/** Stock per resource that attackers cannot loot, raised by Hardened Storage like the capacity. */
export const calculateProtectedStorage = (warehouseLevel: number, factor = 1): number =>
  Math.round(warehouseLevel * 300 * factor);

/** The Dock holds 10 % more than the Hangar: an economy needs more ships than its guard. */
const CREW_FACTOR: Record<CrewBuilding, number> = { dock: 1.1, hangar: 1 };

/**
 * Crew places of a Dock or Hangar; the square term keeps late levels worth their cost, and +10 %
 * per level above 1 lets late levels hold Horus and Reaper fleets. `researchFactor` is the owner's
 * Fleet Coordination.
 */
export const calculateCrewCapacity = (
  building: CrewBuilding,
  level: number,
  researchFactor = 1
): number => {
  const places = Math.floor(
    (10 + level * 10 + Math.max(0, level - 1) ** 2) *
      CREW_FACTOR[building] *
      (1 + Math.max(0, level - 1) * 0.1)
  );
  return Math.floor(places * researchFactor);
};
