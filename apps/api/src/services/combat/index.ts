export {
  getAttackForecast,
  getUserCombatReport,
  getUserCombatReports,
  handleCombatTripArrival,
  startAttack,
} from './combat.js';
export { estimateDefenseScore } from './forecast.js';
export { handleRelocateArrival } from './destruction.js';

// Reads and writes other modules may use; the tables stay owned by this module.
export { listUnresolvedCombatMissionsByUser } from './repositories/combat-missions.js';
