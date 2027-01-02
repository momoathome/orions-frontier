import type { BotStrength } from '../../lib/db/schema/bot-controllers.js';
import { stableHash, STRENGTH_PARAMS } from './profiles.js';

const DECISION_INTERVAL_MS = 60_000;
const DECISION_OFFSET_MAX_MS = 15_000;
const HOUR_MS = 3_600_000;
/** How long a bot stays once it looks in. */
export const VISIT_MS = 15 * 60_000;
/** Visits start up to this share of their interval late, so that no bot keeps time like a clock. */
const MAX_DELAY_SHARE = 0.25;

/**
 * When the bot decides next: about a minute later while it is around, else at its next visit. Like
 * a player it looks in, plays and leaves; how often depends on its strength. The first visit starts
 * when it joins, and all later ones follow from that, so a restart changes nothing.
 */
export function nextDecisionAt(
  { userId, strength, joinedAt }: { userId: string; strength: BotStrength; joinedAt: Date },
  now: Date
): Date {
  // A stable offset spreads the decisions of all bots over the interval.
  const soon = now.getTime() + DECISION_INTERVAL_MS + (stableHash(userId) % DECISION_OFFSET_MAX_MS);
  const interval = STRENGTH_PARAMS[strength].visitEveryHours * HOUR_MS;
  const joined = joinedAt.getTime();
  const visitStart = (visit: number) =>
    joined +
    visit * interval +
    (visit <= 0 ? 0 : stableHash(`${userId}:visit:${visit}`) % (interval * MAX_DELAY_SHARE));

  const visit = Math.floor((soon - joined) / interval);
  const start = visitStart(visit);
  if (soon < start) return new Date(start);
  return new Date(soon < start + VISIT_MS ? soon : visitStart(visit + 1));
}
