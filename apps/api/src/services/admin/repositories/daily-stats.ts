import { eq } from 'drizzle-orm';
import type { DailyTotals } from '@orions-frontier/shared';
import type { QueryDb } from '../../../lib/db/index.js';
import { dailyStats } from '../../../lib/db/schema/daily-stats.js';

export async function hasDailyStats(db: QueryDb, day: string): Promise<boolean> {
  const rows = await db
    .select({ day: dailyStats.day })
    .from(dailyStats)
    .where(eq(dailyStats.day, day));
  return rows.length > 0;
}

/** The first row of a day stays. */
export async function insertDailyStats(
  db: QueryDb,
  row: { day: string; totals: DailyTotals; createdAt: Date }
) {
  await db.insert(dailyStats).values(row).onConflictDoNothing();
}
