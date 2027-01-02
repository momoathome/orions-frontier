export { type BotDecisionOutcome, runBotDecisionTick } from './bot.js';
export { type ConflictOpportunitySnapshot } from './goals/conflict.js';
export { BOT_RESOURCE_PREFERENCE_WEIGHTS } from './goals/shared.js';
export { GOAL_BOT_STRATEGY, GOAL_BOT_STRATEGY_VERSION, strengthForUser } from './profiles.js';
export { botCountForPlayer, seedBotsForNewPlayer } from './provision.js';

// Reads other modules may use; the table stays owned by this module.
export {
  countBotsByProfileAndGoal,
  listBots,
  listStationsOfBots,
} from './repositories/bot-controllers.js';
