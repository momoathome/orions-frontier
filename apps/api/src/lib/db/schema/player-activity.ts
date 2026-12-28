import { date, index, integer, pgTable, primaryKey, uuid } from 'drizzle-orm/pg-core';
import { users } from './users.js';

/** One row per player and UTC day in the game; pruned after a while (see the privacy page). */
export const playerActivity = pgTable(
  'player_activity',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    day: date('day').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.day] }),
    index('player_activity_day_idx').on(table.day),
  ]
);

/** Players per signup day who were active on a day. Outlives pruned days and deleted accounts. */
export const activityTotals = pgTable(
  'activity_totals',
  {
    signupDay: date('signup_day').notNull(),
    day: date('day').notNull(),
    players: integer('players').notNull(),
  },
  (table) => [primaryKey({ columns: [table.signupDay, table.day] })]
);
