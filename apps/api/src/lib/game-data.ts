import {
  ATTACK_PROTECTION_DURATION_MS,
  BASE_STATION_INTEGRITY,
  buildings,
  calculateBuildingBuildTime,
  calculateBuildingEffect,
  calculateBuildingUpgradeCost,
  calculateDefenseUpgradeBuildTime,
  calculateDefenseUpgradeCost,
  calculateDefenseUpgradeEffect,
  calculateResearchCost,
  calculateResearchDuration,
  COMBAT,
  defenseUpgrades,
  durationFactor,
  INFLUENCE_FLEET_SHARE,
  INFLUENCE_RESOURCES_PER_POINT,
  LAB_SLOT_LEVEL,
  LAB_SPEED_CAP,
  LAB_SPEED_PER_LEVEL,
  researchDefinitions,
  researchRequirements,
  resources,
  SIEGE,
  spacecrafts,
  TRAVEL_SPEED_FACTOR,
  unlocksByBuildingLevel,
  WARP,
} from '@orions-frontier/game-config';
import type { GameData } from '@orions-frontier/shared';

const levelsUpTo = (max: number) => Array.from({ length: max }, (_, index) => index + 1);

/** The balancing for wikis and tools, from the same functions as the game and the `/data` page. */
export const gameData = (): GameData => ({
  resources: Object.values(resources).map(({ key, name }) => ({ key, name })),
  buildings: buildings.map((building) => {
    const { key, maxLevel } = building;
    const unlocks = unlocksByBuildingLevel(key);
    return {
      ...building,
      levels: levelsUpTo(maxLevel).map((level) => ({
        level,
        costs: level > 1 ? calculateBuildingUpgradeCost(key, level) : [],
        durationSeconds: level > 1 ? calculateBuildingBuildTime(key, level) : null,
        effects: calculateBuildingEffect(key, level),
        unlocks: unlocks[level] ?? [],
      })),
    };
  }),
  defenses: defenseUpgrades.map(({ startingLevel: _, ...upgrade }) => ({
    ...upgrade,
    levels: levelsUpTo(upgrade.maxLevel).map((level) => ({
      level,
      costs: calculateDefenseUpgradeCost(upgrade.key, level),
      durationSeconds: calculateDefenseUpgradeBuildTime(upgrade.key, level),
      effects: calculateDefenseUpgradeEffect(upgrade.key, level),
    })),
  })),
  research: researchDefinitions.map((definition) => {
    const { key, maxLevel, effect } = definition;
    return {
      ...definition,
      levels: levelsUpTo(maxLevel).map((level) => ({
        level,
        costs: calculateResearchCost(key, level),
        durationSeconds: calculateResearchDuration(key, level, []),
        effect: effect ? effect.perLevel * level : null,
        requirements: researchRequirements(key, level),
      })),
    };
  }),
  ships: spacecrafts,
  formulas: {
    travel: { speedFactor: TRAVEL_SPEED_FACTOR },
    warp: {
      speed: WARP.SPEED,
      hydrogeniumPerCrewPer1000: WARP.HYDROGENIUM_PER_CREW_PER_1000,
    },
    duration: { minFactor: durationFactor(100) },
    laboratory: {
      percentPerLevel: LAB_SPEED_PER_LEVEL,
      maxPercent: LAB_SPEED_CAP,
      extraSlotLevel: LAB_SLOT_LEVEL,
    },
    combat: {
      lossExponent: COMBAT.LOSS_EXPONENT,
      lootShare: COMBAT.LOOT_SHARE,
      shipDebrisShare: COMBAT.SHIP_DEBRIS_SHARE,
      stationDebrisShare: COMBAT.STATION_DEBRIS_SHARE,
    },
    integrity: {
      base: BASE_STATION_INTEGRITY,
      bomberDamage: SIEGE.BOMBER_DAMAGE,
      toughnessBase: SIEGE.TOUGHNESS_BASE,
      toughnessGrowth: SIEGE.TOUGHNESS_GROWTH,
      healSharePerHour: SIEGE.HEAL_SHARE_PER_HOUR,
      braceBase: SIEGE.BRACE_BASE,
      braceMin: SIEGE.BRACE_MIN,
      braceMax: SIEGE.BRACE_MAX,
      sideHitShare: SIEGE.SIDE_HIT_SHARE,
      repairFactor: SIEGE.REPAIR_FACTOR,
    },
    protection: { hours: ATTACK_PROTECTION_DURATION_MS / 3_600_000 },
    influence: {
      resourcesPerPoint: INFLUENCE_RESOURCES_PER_POINT,
      fleetShare: INFLUENCE_FLEET_SHARE,
    },
  },
});
