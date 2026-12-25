import type { AchievementKey, CounterKey } from '@orions-frontier/shared';
import {
  bigint,
  integer,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// Neither table references `users`: settlements write here while they hold station locks, and the
// foreign key check would lock the user row after them, the reverse of every other transaction.
// Deleting an account clears both tables by hand.

/** Account-wide totals and highest values that achievements measure. */
export const userCounters = pgTable(
  'user_counters',
  {
    userId: uuid('user_id').notNull(),
    key: varchar('key', { length: 32 }).$type<CounterKey>().notNull(),
    value: bigint('value', { mode: 'number' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.key] })]
);

export const userAchievements = pgTable(
  'user_achievements',
  {
    userId: uuid('user_id').notNull(),
    achievementKey: varchar('achievement_key', { length: 32 }).$type<AchievementKey>().notNull(),
    tier: integer('tier').notNull(),
    unlockedAt: timestamp('unlocked_at').notNull(),
    /** When the player was shown it. */
    seenAt: timestamp('seen_at'),
  },
  (table) => [primaryKey({ columns: [table.userId, table.achievementKey, table.tier] })]
);
