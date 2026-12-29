import type { DailyTotals } from '@orions-frontier/shared';
import { date, jsonb, pgTable, timestamp } from 'drizzle-orm/pg-core';

/** State of the world once per UTC day, as sums without names; written by the first run that day. */
export const dailyStats = pgTable('daily_stats', {
  day: date('day').primaryKey(),
  totals: jsonb('totals').$type<DailyTotals>().notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});
