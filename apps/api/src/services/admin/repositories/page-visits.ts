import { between, desc, min, sql, sum } from 'drizzle-orm';
import type { VisitRequest } from '@orions-frontier/shared';
import type { QueryDb } from '../../../lib/db/index.js';
import { pageVisits } from '../../../lib/db/schema/page-visits.js';

export async function addPageVisit(db: QueryDb, day: string, { page, lang }: VisitRequest) {
  await db
    .insert(pageVisits)
    .values({ day, page, lang, visits: 1 })
    .onConflictDoUpdate({
      target: [pageVisits.day, pageVisits.page, pageVisits.lang],
      set: { visits: sql`${pageVisits.visits} + 1` },
    });
}

export async function findFirstVisitDay(db: QueryDb) {
  const [row] = await db.select({ day: min(pageVisits.day) }).from(pageVisits);
  return row?.day ?? null;
}

/** Per page and language, most visits first. */
export function sumVisitsPerPage(db: QueryDb, from: string, to: string) {
  const visits = sum(pageVisits.visits).mapWith(Number);
  return db
    .select({ page: pageVisits.page, lang: pageVisits.lang, visits })
    .from(pageVisits)
    .where(between(pageVisits.day, from, to))
    .groupBy(pageVisits.page, pageVisits.lang)
    .orderBy(desc(visits), pageVisits.page, pageVisits.lang);
}
