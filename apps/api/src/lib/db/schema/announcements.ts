import { pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

/** What the operator tells all players. */
export const announcements = pgTable('announcements', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: varchar('title', { length: 120 }).notNull(),
  /** Empty for a notice, which is only a banner. */
  body: varchar('body', { length: 4000 }).notNull(),
  bannerUntil: timestamp('banner_until').notNull(),
  createdAt: timestamp('created_at').notNull(),
});
