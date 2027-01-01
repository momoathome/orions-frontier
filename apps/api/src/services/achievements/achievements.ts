import { ACHIEVEMENTS, type AchievementDefinition } from '@orions-frontier/game-config';
import {
  counterKeys,
  type AchievementState,
  type AchievementUnlock,
  type CounterKey,
} from '@orions-frontier/shared';
import {
  completionEventId,
  type AchievementUnlockedEvent,
  type PlaytestCompletionEvent,
} from '../../lib/completion-events.js';
import { getDb, type Tx } from '../../lib/db/index.js';
import { publishUserEvent } from '../../lib/realtime.js';
import { contractWorkOf, recordContractWork } from './contract-work.js';
import { progressOf } from './progress.js';
import {
  changeCounters,
  insertUnlocks,
  listCounters,
  listUnlocked,
  markUnlocksSeen,
  type CounterChange,
} from './repositories/user-achievements.js';

const HIGHEST = counterKeys.filter((key) => key.startsWith('max_'));
const isHighest = (key: CounterKey) => HIGHEST.includes(key);

/** One change per user and counter, in a fixed order; nothing for zero. */
export function mergeChanges(changes: CounterChange[]): CounterChange[] {
  const merged = new Map<string, CounterChange>();
  for (const change of changes) {
    if (change.amount <= 0) continue;
    const id = `${change.userId}:${change.key}`;
    const known = merged.get(id)?.amount ?? 0;
    merged.set(id, {
      ...change,
      amount: isHighest(change.key) ? Math.max(known, change.amount) : known + change.amount,
    });
  }
  return [...merged.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, change]) => change);
}

/** Tiers whose target lies above `before` and is reached by `now`. */
export const reachedTiers = (
  definition: AchievementDefinition,
  before: number,
  now: number
): number[] =>
  definition.tiers.flatMap((target, index) =>
    target > before && target <= now ? [index + 1] : []
  );

/**
 * Counts what `events` and `changes` add, also for running contracts, and unlocks every tier reached. Call it last in the
 * transaction that settles the work: progress then counts exactly once, and the counter rows are
 * locked after everything else. Hand the returned events to the logbook and `announceUnlocks`
 * after the commit.
 */
export async function recordProgress(
  tx: Tx,
  at: Date,
  events: readonly PlaytestCompletionEvent[],
  changes: readonly CounterChange[] = []
): Promise<AchievementUnlockedEvent[]> {
  await recordContractWork(tx, at, events.flatMap(contractWorkOf));
  const merged = mergeChanges([...events.flatMap(progressOf), ...changes]);
  if (merged.length === 0) return [];
  const values = await changeCounters(tx, merged, HIGHEST);

  const reached: (AchievementUnlock & { userId: string })[] = [];
  for (const { userId, key, amount: now } of values) {
    const added = merged.find((change) => change.userId === userId && change.key === key)?.amount;
    // A highest value does not tell what it was before; tiers unlocked earlier are skipped below.
    const before = isHighest(key) ? 0 : now - (added ?? 0);
    for (const definition of ACHIEVEMENTS) {
      if (!definition.counters.includes(key)) continue;
      let [from, to] = [before, now];
      if (definition.counters.length > 1) {
        // known-limit: two settlements of one player at the same moment could each miss the other's
        // resource; the world tick settles one after another, so lift this if ticks run in parallel.
        if (before > 0) continue;
        const all = new Map((await listCounters(tx, userId)).map((row) => [row.key, row.value]));
        [from, to] = [0, Math.min(...definition.counters.map((other) => all.get(other) ?? 0))];
      }
      for (const tier of reachedTiers(definition, from, to)) {
        reached.push({ userId, key: definition.key, tier });
      }
    }
  }
  if (reached.length === 0) return [];
  return (await insertUnlocks(tx, reached, at)).map(({ userId, key, tier }) => ({
    type: 'achievement_unlocked',
    eventId: completionEventId('achievement_unlocked', userId, `${key}-${tier}`),
    occurredAt: at,
    userId,
    stationId: null,
    achievementKey: key,
    tier,
  }));
}

/** Tells open game tabs, which then load what the player has not been shown. After the commit. */
export function announceUnlocks(events: readonly PlaytestCompletionEvent[]): void {
  const users = new Set(
    events.flatMap((event) => (event.type === 'achievement_unlocked' ? [event.userId] : []))
  );
  for (const userId of users) publishUserEvent(userId, 'achievement_unlocked', {});
}

export async function getAchievements(userId: string): Promise<AchievementState> {
  const [counters, unlocked] = await Promise.all([
    listCounters(getDb(), userId),
    listUnlocked(getDb(), userId),
  ]);
  return {
    counters: Object.fromEntries(counters.map(({ key, value }) => [key, value])),
    unlocked: unlocked.map((row) => ({
      key: row.achievementKey,
      tier: row.tier,
      unlockedAt: row.unlockedAt.toISOString(),
      seen: row.seenAt !== null,
    })),
  };
}

export const markAchievementsSeen = (userId: string, unlocks: AchievementUnlock[]) =>
  markUnlocksSeen(getDb(), userId, unlocks, new Date());
