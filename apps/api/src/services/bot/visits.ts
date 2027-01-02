import type { BotStrength } from '../../lib/db/schema/bot-controllers.js';
import { stableHash, STRENGTH_PARAMS } from './profiles.js';

const DECISION_INTERVAL_MS = 60_000;
const DECISION_OFFSET_MAX_MS = 15_000;
const HOUR_MS = 3_600_000;
/** How long a bot stays once it looks in. */
export const VISIT_MS = 15 * 60_000;
/** Visits start up to this share of their interval late, so that no bot keeps time like a clock. */
const MAX_DELAY_SHARE = 0.25;

/** A bot with the rhythm of its visits. */
export interface Visitor {
  userId: string;
  strength: BotStrength;
  joinedAt: Date;
}

/** When a visit starts and the number of the latest one that could have started by `at`. */
function visitsOf({ userId, strength, joinedAt }: Visitor) {
  const interval = STRENGTH_PARAMS[strength].visitEveryHours * HOUR_MS;
  const joined = joinedAt.getTime();
  return {
    startOf: (visit: number) =>
      joined +
      visit * interval +
      (visit <= 0 ? 0 : stableHash(`${userId}:visit:${visit}`) % (interval * MAX_DELAY_SHARE)),
    numberAt: (at: number) => Math.floor((at - joined) / interval),
  };
}

/** Whether the bot has not decided yet on the visit it is on. */
export function startsVisit(bot: Visitor & { lastDecisionAt: Date }, now: Date): boolean {
  return bot.lastDecisionAt.getTime() < visitEndsAt(bot, now).getTime() - VISIT_MS;
}

/** When the visit the bot is on ends. */
export function visitEndsAt(bot: Visitor, now: Date): Date {
  const { startOf, numberAt } = visitsOf(bot);
  return new Date(startOf(numberAt(now.getTime())) + VISIT_MS);
}

/**
 * When the bot decides next: about a minute later while it is around, else at its next visit. Like
 * a player it looks in, plays and leaves; how often depends on its strength. The first visit starts
 * when it joins, and all later ones follow from that, so a restart changes nothing.
 */
export function nextDecisionAt(bot: Visitor, now: Date): Date {
  // A stable offset spreads the decisions of all bots over the interval.
  const soon =
    now.getTime() + DECISION_INTERVAL_MS + (stableHash(bot.userId) % DECISION_OFFSET_MAX_MS);
  const { startOf, numberAt } = visitsOf(bot);
  const visit = numberAt(soon);
  const start = startOf(visit);
  if (soon < start) return new Date(start);
  return new Date(soon < start + VISIT_MS ? soon : startOf(visit + 1));
}
