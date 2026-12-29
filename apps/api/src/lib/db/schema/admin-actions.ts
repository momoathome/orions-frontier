import type { AdminAction } from '@orions-frontier/shared';
import { index, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users.js';

/** What an admin did to a player's account and why; deleted with the account. */
export const adminActions = pgTable(
  'admin_actions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => users.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    action: varchar('action', { length: 16 }).$type<AdminAction>().notNull(),
    reason: varchar('reason', { length: 500 }).notNull(),
    /** Only of a rename. */
    previousName: varchar('previous_name', { length: 50 }),
    createdAt: timestamp('created_at').notNull(),
  },
  (table) => [index('admin_actions_user_id_idx').on(table.userId)]
);
