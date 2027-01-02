export { type BotDecisionOutcome, runBotDecisionTick } from './bot.js';
export { type ConflictOpportunitySnapshot } from './goals/conflict.js';
export { BOT_RESOURCE_PREFERENCE_WEIGHTS } from './goals/shared.js';
export { GOAL_BOT_STRATEGY, GOAL_BOT_STRATEGY_VERSION } from './profiles.js';
export { BOT_REACH, SLOTS_KEPT_FREE } from './placement.js';
export { isActivePlayer, runBotArrivalTick, seedBotsForNewPlayer, settleBot } from './provision.js';

// Reads and writes other modules may use; the table stays owned by this module.
export {
  type BotFilter,
  countBotsByKind,
  countBotsByStrength,
  deleteBotController,
  findBotControllerForUpdate,
  listBots,
  listStationsOfBots,
  updateBotController,
} from './repositories/bot-controllers.js';
export {
  type BotSettingsRow,
  claimArrivalNumber,
  findBotSettings,
  findBotSettingsForUpdate,
  updateBotSettings,
} from './repositories/bot-settings.js';
