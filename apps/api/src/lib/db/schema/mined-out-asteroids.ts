import type { AsteroidKind } from '@orions-frontier/shared';
import { bigint, date, integer, pgTable, primaryKey, varchar } from 'drizzle-orm/pg-core';

/** Asteroids, debris and wrecks mined out per UTC day; the rows themselves are deleted. */
export const minedOutAsteroids = pgTable(
  'mined_out_asteroids',
  {
    day: date('day').notNull(),
    kind: varchar('kind', { length: 16 }).$type<AsteroidKind>().notNull(),
    asteroids: integer('asteroids').notNull(),
    /** What their veins held at the start. */
    units: bigint('units', { mode: 'number' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.day, table.kind] })]
);
