export {
  announceUnlocks,
  getAchievements,
  markAchievementsSeen,
  recordProgress,
} from './achievements.js';
export { builtShipsProgress } from './progress.js';

// Reads and writes other modules may use; the tables stay owned by this module.
export { deleteAchievementsOfUser, type CounterChange } from './repositories/user-achievements.js';
