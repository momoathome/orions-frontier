import { and, desc, eq, gt, inArray, lte } from 'drizzle-orm';
import type { LogbookEntryType } from '@orions-frontier/shared';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { logbookEntries } from '../../../lib/db/schema/logbook-entries.js';

export type NewLogbookEntry = typeof logbookEntries.$inferInsert;

/** Skips entries whose event was already recorded. */
export async function insertLogbookEntries(db: QueryDb, rows: NewLogbookEntry[]) {
  await db.insert(logbookEntries).values(rows).onConflictDoNothing();
}

export function listLogbookEntriesByUser(
  db: QueryDb,
  userId: string,
  page: { limit: number; offset: number; type?: LogbookEntryType }
) {
  return db
    .select()
    .from(logbookEntries)
    .where(
      and(
        eq(logbookEntries.userId, userId),
        page.type ? eq(logbookEntries.type, page.type) : undefined
      )
    )
    .orderBy(desc(logbookEntries.occurredAt), desc(logbookEntries.eventId))
    .limit(page.limit)
    .offset(page.offset);
}

export function listLogbookEntriesInPeriod(
  db: QueryDb,
  userId: string,
  period: { since: Date; until: Date },
  types: LogbookEntryType[],
  limit: number
) {
  return db
    .select()
    .from(logbookEntries)
    .where(
      and(
        eq(logbookEntries.userId, userId),
        inArray(logbookEntries.type, types),
        gt(logbookEntries.occurredAt, period.since),
        lte(logbookEntries.occurredAt, period.until)
      )
    )
    .orderBy(desc(logbookEntries.occurredAt), desc(logbookEntries.eventId))
    .limit(limit);
}

export async function deleteLogbookOfUser(tx: Tx, userId: string) {
  await tx.delete(logbookEntries).where(eq(logbookEntries.userId, userId));
}
