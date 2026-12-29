import type { AdminPeriod, AdminVisitors, VisitRequest } from '@orions-frontier/shared';
import { getDb, type QueryDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { addDays, utcDay } from '../../lib/utc-day.js';
import { countSignupsPerDay } from '../auth/index.js';
import { addPageVisit, findFirstVisitDay, sumVisitsPerPage } from './repositories/page-visits.js';
import { sumOf } from './sums.js';

/** Search engines, link previews and headless browsers. Cubot is a phone. */
const CRAWLER =
  /(?<!cu)bot|crawl|spider|slurp|preview|headless|phantomjs|lighthouse|externalhit|externalagent|externalfetcher|whatsapp|google-|googleother/i;

/** Whether a browser identification is missing or that of a program; it is stored nowhere. */
export const isCrawler = (userAgent: string | undefined): boolean =>
  !userAgent || CRAWLER.test(userAgent);

export const countVisit = (visit: VisitRequest, now = gameNow()): Promise<void> =>
  addPageVisit(getDb(), utcDay(now), visit);

/** The first counted day began halfway and today is not over, so neither enters the sums. */
export async function loadVisitors(
  db: QueryDb,
  days: AdminPeriod,
  today: string
): Promise<AdminVisitors> {
  const firstCountedDay = await findFirstVisitDay(db);
  if (firstCountedDay === null) return { firstCountedDay, counted: null };
  const periodStart = addDays(today, 1 - days);
  const firstFullDay = addDays(firstCountedDay, 1);
  const from = periodStart > firstFullDay ? periodStart : firstFullDay;
  const to = addDays(today, -1);
  if (from > to) return { firstCountedDay, counted: null };
  const [pages, signups] = await Promise.all([
    sumVisitsPerPage(db, from, to),
    countSignupsPerDay(db, from, to),
  ]);
  return {
    firstCountedDay,
    counted: {
      from,
      to,
      visits: sumOf(pages, (row) => row.visits),
      signups: sumOf(signups, (row) => row.players),
      pages,
    },
  };
}
