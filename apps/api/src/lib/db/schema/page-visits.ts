import type { VisitLang, VisitPage } from '@orions-frontier/shared';
import { date, integer, pgTable, primaryKey, varchar } from 'drizzle-orm/pg-core';

/** How often a public page was the first one opened, per UTC day; nothing about who opened it. */
export const pageVisits = pgTable(
  'page_visits',
  {
    day: date('day').notNull(),
    page: varchar('page', { length: 16 }).$type<VisitPage>().notNull(),
    lang: varchar('lang', { length: 2 }).$type<VisitLang>().notNull(),
    visits: integer('visits').notNull(),
  },
  (table) => [primaryKey({ columns: [table.day, table.page, table.lang] })]
);
