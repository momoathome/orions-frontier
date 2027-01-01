export {
  changePassword,
  confirmPassword,
  findResettableUser,
  findSessionUser,
  findUserById,
  loginUser,
  markUserSeen,
  pruneActivity,
  registerUser,
  resetPassword,
  toAuthenticatedUser,
} from './auth.js';
export { applyAdminAction } from './admin-actions.js';
export {
  addPlayerNote,
  getPlayerNotes,
  prunePlayerNotes,
  removePlayerNote,
} from './player-notes.js';
export { createApiToken, findApiTokenUser, listApiTokens, revokeApiToken } from './api-tokens.js';

// Reads and writes other modules may use; the tables stay owned by this module.
export {
  deleteAdminActionsOfUser,
  insertAdminAction,
  type ActionLogScope,
  countAdminActions,
  listAdminActions,
} from './repositories/admin-actions.js';
export { deletePlayerNotesOfUser } from './repositories/player-notes.js';
export { deleteApiTokensOfUser } from './repositories/api-tokens.js';
export {
  countActivePlayers,
  deleteActivityOfUser,
  findFirstCountedDay,
  listActiveDays,
  listActiveDaysOfUsers,
  listReturningPlayers,
  sumActivePlayersPerDay,
} from './repositories/player-activity.js';
export {
  countClosedPlayers,
  countOpenAccounts,
  countSignupsPerDay,
  listOpenAccounts,
  listOpenSignups,
  findUserByEmail,
  findUserByUsername,
  findUserForUpdate,
  insertUser,
  listPlayersWithActivity,
  listUsersByIds,
  updateUser,
} from './repositories/users.js';
