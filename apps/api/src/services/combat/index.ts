export {
  getAttackForecast,
  getUserCombatReport,
  getUserCombatReports,
  handleCombatTripArrival,
  recallAttack,
  startAttack,
} from './combat.js';
export { getVisibleCombats } from './visible-combats.js';
export { getStationDefensePower } from './defense-power.js';
export { estimateDefenseScore } from './forecast.js';
export { listDiplomacy } from './war-score.js';
export { destroyStation, endTripMission, handleRelocateArrival } from './destruction.js';
export {
  handleSupportArrival,
  listGarrisons,
  recallGarrison,
  returnOrphanedGarrisons,
  startSupport,
} from './support.js';

// Reads and writes other modules may use; the tables stay owned by this module.
export {
  countAttacksByDefender,
  findOpenAttackLandsAt,
  listCombatPartiesByIds,
  listLatestAttackDays,
  listPlayersAttackedAroundLastVisit,
  listUnresolvedCombatMissionsByUser,
  sumBattlesByAttacker,
  sumBattlesByDefender,
} from './repositories/combat-missions.js';
export { countStationedGarrisons } from './repositories/garrisons.js';
