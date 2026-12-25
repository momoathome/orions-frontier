import type { AchievementUnlock, CounterKey } from '@orions-frontier/shared';
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { userAchievements, userCounters } from '../../../lib/db/schema/user-achievements.js';

export interface CounterChange {
  userId: string;
  key: CounterKey;
  amount: number;
}

/**
 * Adds the amounts, or keeps the higher value for `highest` keys, and returns the new values. Give
 * every user and key at most once, in a fixed order, so two transactions cannot block each other.
 */
export async function changeCounters(
  tx: Tx,
  changes: CounterChange[],
  highest: readonly CounterKey[]
): Promise<CounterChange[]> {
  return tx
    .insert(userCounters)
    .values(changes.map(({ userId, key, amount }) => ({ userId, key, value: amount })))
    .onConflictDoUpdate({
      target: [userCounters.userId, userCounters.key],
      set: {
        value: sql`case when ${userCounters.key} in ${highest}
          then greatest(${userCounters.value}, excluded.value)
          else ${userCounters.value} + excluded.value end`,
      },
    })
    .returning({ userId: userCounters.userId, key: userCounters.key, amount: userCounters.value });
}

export function listCounters(db: QueryDb, userId: string) {
  return db.select().from(userCounters).where(eq(userCounters.userId, userId));
}

/** Returns only what was not unlocked before. */
export async function insertUnlocks(
  tx: Tx,
  unlocks: (AchievementUnlock & { userId: string })[],
  unlockedAt: Date
): Promise<(AchievementUnlock & { userId: string })[]> {
  return tx
    .insert(userAchievements)
    .values(
      unlocks.map(({ userId, key, tier }) => ({ userId, achievementKey: key, tier, unlockedAt }))
    )
    .onConflictDoNothing()
    .returning({
      userId: userAchievements.userId,
      key: userAchievements.achievementKey,
      tier: userAchievements.tier,
    });
}

export function listUnlocked(db: QueryDb, userId: string) {
  return db
    .select()
    .from(userAchievements)
    .where(eq(userAchievements.userId, userId))
    .orderBy(userAchievements.unlockedAt, userAchievements.achievementKey, userAchievements.tier);
}

export async function markUnlocksSeen(
  db: QueryDb,
  userId: string,
  unlocks: AchievementUnlock[],
  seenAt: Date
) {
  await db
    .update(userAchievements)
    .set({ seenAt })
    .where(
      and(
        eq(userAchievements.userId, userId),
        isNull(userAchievements.seenAt),
        or(
          ...unlocks.map(({ key, tier }) =>
            and(eq(userAchievements.achievementKey, key), eq(userAchievements.tier, tier))
          )
        )
      )
    );
}

export async function deleteAchievementsOfUser(tx: Tx, userId: string) {
  await tx.delete(userCounters).where(eq(userCounters.userId, userId));
  await tx.delete(userAchievements).where(eq(userAchievements.userId, userId));
}
