export {
  ATTACK_PROTECTION_DURATION_MS,
  attackProtectionEndsAt,
  MIN_COLONY_CARGO,
  STARTING_RESOURCES,
  isAttackProtected,
  resources,
} from './resources.js';
export {
  CORE_PROTECTION_INTEGRITY,
  coarseIntegrity,
  isCoreProtected,
  peakLevelOf,
  stationIntegrity,
} from './integrity.js';
export {
  applySiegeDamage,
  currentDamage,
  pointDefenseKills,
  levelToughness,
  repairFactor,
  SIEGE,
  siegeDamage,
} from './siege.js';
export {
  calculateCrewUsage,
  canMineAsteroid,
  fleetFormation,
  fleetSizeClass,
  MASSIVE_ASTEROID_MINERS,
  getSpacecraft,
  missionCraft,
  requireSpacecraft,
  spacecrafts,
  VOYAGER_DRONE,
} from './spacecrafts.js';
export type { SpacecraftSeedDefinition } from './spacecrafts.js';
export { DRONE_PRICE, dronePrice, dronePriceBaseAfterLaunch } from './drone-price.js';
export {
  buildings,
  getBuilding,
  calculateBuildingUpgradeCost,
  discountedBuildingUpgradeCost,
  calculateBuildingBuildTime,
  calculateBuildingEffect,
  calculateConstructionSpeedBonus,
  calculateCrewCapacity,
  calculateProtectedStorage,
  calculateScannerRange,
  calculateShipyardBuildBonus,
  calculateStorageCapacity,
} from './buildings.js';
export type { BuildingSeedDefinition } from './buildings.js';
export {
  calculateDefenseUpgradeBuildTime,
  calculateDefenseUpgradeCost,
  calculateDefenseUpgradeEffect,
  defenseUpgrades,
  getDefenseUpgrade,
} from './defense.js';
export type { DefenseUpgradeSeedDefinition } from './defense.js';
export {
  calculateResearchCost,
  calculateResearchDuration,
  calculateResearchSlots,
  getResearchDefinition,
  isResearchKey,
  LAB_SLOT_LEVEL,
  LAB_SPEED_CAP,
  LAB_SPEED_PER_LEVEL,
  laboratoryBonus,
  requirementBlockers,
  researchBlockers,
  researchDefinitions,
  researchRequirements,
  RESEARCH_TIERS,
  unlocksByBuildingLevel,
} from './research.js';
export {
  applyBuildingCostDiscount,
  durationFactor,
  researchModifiers,
} from './research-effects.js';
export type { ResearchModifiers } from './research-effects.js';
export {
  calculateInfluence,
  INFLUENCE_FLEET_SHARE,
  INFLUENCE_RESOURCES_PER_POINT,
  investedUpgradeCosts,
} from './influence.js';
export type { InfluenceInput } from './influence.js';
export { colonyCargoProblem, defaultColonyCargo, SETTLER_KEY } from './colony.js';
export { COMBAT } from './combat.js';
export { BATTLE_SCENE, battleSeconds } from './battle-scene.js';
export { TRAVEL_SPEED_FACTOR, WARP, warpCost } from './warp.js';
export { ALLIANCE, canAllianceAction, MAX_ALLIANCE_MEMBERS } from './alliance.js';
export type { AllianceAction } from './alliance.js';
export { ONBOARDING_MISSIONS } from './onboarding.js';
export type { OnboardingMissionDefinition } from './onboarding.js';
export { FEEDBACK } from './feedback.js';
export { MESSAGES } from './messages.js';
export {
  ACHIEVEMENT_CATEGORIES,
  achievementGoal,
  ACHIEVEMENTS,
  achievementTitle,
  TIER_NAMES,
} from './achievements.js';
export type { AchievementCategory, AchievementDefinition } from './achievements.js';
