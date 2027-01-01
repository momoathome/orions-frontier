import { and, count, desc, eq, gt, lte, max, sql, sum } from 'drizzle-orm';
import type { AdminErrorSource } from '@orions-frontier/shared';
import type { QueryDb } from '../../../lib/db/index.js';
import { backups, errorCounts } from '../../../lib/db/schema/server-state.js';

/** Adds to what the same hour counted before. */
export async function addErrorCounts(db: QueryDb, rows: (typeof errorCounts.$inferInsert)[]) {
  await db
    .insert(errorCounts)
    .values(rows)
    .onConflictDoUpdate({
      target: [errorCounts.hour, errorCounts.source, errorCounts.message],
      set: {
        count: sql`${errorCounts.count} + excluded.count`,
        lastAt: sql`greatest(${errorCounts.lastAt}, excluded.last_at)`,
      },
    });
}

/** Each message once with its sum, the last one first. */
export function listErrorCounts(db: QueryDb, after: Date, limit: number) {
  const lastAt = max(errorCounts.lastAt);
  return db
    .select({
      source: errorCounts.source,
      message: errorCounts.message,
      count: sum(errorCounts.count).mapWith(Number),
      lastAt: sql<Date>`${lastAt}`.mapWith(errorCounts.lastAt),
    })
    .from(errorCounts)
    .where(gt(errorCounts.hour, after))
    .groupBy(errorCounts.source, errorCounts.message)
    .orderBy(desc(lastAt), errorCounts.message)
    .limit(limit);
}

/** All errors of one source, and how many different ones. */
export async function sumErrorCounts(db: QueryDb, source: AdminErrorSource, after: Date) {
  const [row] = await db
    .select({
      errors: sql<number>`coalesce(${sum(errorCounts.count)}, 0)`.mapWith(Number),
      kinds: sql<number>`${count(sql`distinct ${errorCounts.message}`)}`.mapWith(Number),
    })
    .from(errorCounts)
    .where(and(eq(errorCounts.source, source), gt(errorCounts.hour, after)));
  return row ?? { errors: 0, kinds: 0 };
}

export async function deleteErrorCountsUntil(db: QueryDb, until: Date) {
  await db.delete(errorCounts).where(lte(errorCounts.hour, until));
}

export async function findLastBackup(db: QueryDb) {
  const [row] = await db.select().from(backups).orderBy(desc(backups.finishedAt)).limit(1);
  return row;
}
