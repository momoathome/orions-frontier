import type { SectorFeatures } from '@orions-frontier/shared';
import {
  pgTable,
  uuid,
  integer,
  varchar,
  timestamp,
  uniqueIndex,
  jsonb,
} from 'drizzle-orm/pg-core';

export const sectors = pgTable(
  'sectors',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sectorX: integer('sector_x').notNull(),
    sectorY: integer('sector_y').notNull(),
    seed: varchar('seed', { length: 256 }).notNull(),
    /** Public scenery from world generation; `{}` on sectors created before it existed. */
    features: jsonb('features').$type<SectorFeatures>().notNull().default({}),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [uniqueIndex('sectors_coords_unique').on(table.sectorX, table.sectorY)]
);
