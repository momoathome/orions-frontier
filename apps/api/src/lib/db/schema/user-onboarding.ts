import type { OnboardingMissionKey } from '@orions-frontier/shared';
import { boolean, pgTable, primaryKey, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users.js';

// One row per claimed beginner mission; the primary key pays each mission at most once.
export const userOnboarding = pgTable(
  'user_onboarding',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    missionKey: varchar('mission_key', { length: 64 }).$type<OnboardingMissionKey>().notNull(),
    claimedAt: timestamp('claimed_at').notNull().defaultNow(),
    /** An optional mission claimed undone; null for claims from before this column. */
    skipped: boolean('skipped'),
  },
  (table) => [primaryKey({ columns: [table.userId, table.missionKey] })]
);
