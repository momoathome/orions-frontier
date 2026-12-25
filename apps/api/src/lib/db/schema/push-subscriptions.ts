import type { NotificationKind } from '@orions-frontier/shared';
import { index, integer, jsonb, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users.js';

/** A browser that gets notifications; the endpoint belongs to one account at a time. */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    endpoint: varchar('endpoint', { length: 1000 }).primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    p256dh: varchar('p256dh', { length: 100 }).notNull(),
    auth: varchar('auth', { length: 40 }).notNull(),
    muted: jsonb('muted').$type<NotificationKind[]>().notNull().default([]),
    /** Of the login that subscribed; a new password ends notifications like every other session. */
    tokenVersion: integer('token_version').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (table) => [index('push_subscriptions_user_idx').on(table.userId)]
);
