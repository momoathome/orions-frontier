import type { AdminErrorSource } from '@orions-frontier/shared';
import { sql } from 'drizzle-orm';
import { bigint, integer, pgTable, primaryKey, timestamp, varchar } from 'drizzle-orm/pg-core';

/** Logged errors per hour, without account or address; pruned after a day. */
export const errorCounts = pgTable(
  'error_counts',
  {
    hour: timestamp('hour').notNull(),
    source: varchar('source', { length: 8 }).$type<AdminErrorSource>().notNull(),
    message: varchar('message', { length: 300 }).notNull(),
    count: integer('count').notNull(),
    lastAt: timestamp('last_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.hour, table.source, table.message] })]
);

/** Written by `deploy/backup.sh` after every dump, because the API cannot see the files. */
export const backups = pgTable('backups', {
  finishedAt: timestamp('finished_at')
    .primaryKey()
    .default(sql`(now() at time zone 'utc')`),
  sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
});
