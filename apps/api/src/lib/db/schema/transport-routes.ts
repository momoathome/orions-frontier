import { boolean, pgTable, uuid, integer, varchar, timestamp, index } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { ResourceKey } from '@orions-frontier/shared';
import { stations } from './stations.js';

/** A standing order: freighters shuttle one resource between two of the owner's stations. */
export const transportRoutes = pgTable(
  'transport_routes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fromStationId: uuid('from_station_id')
      .notNull()
      .references(() => stations.id),
    toStationId: uuid('to_station_id')
      .notNull()
      .references(() => stations.id),
    spacecraftKey: varchar('spacecraft_key', { length: 64 }).notNull(),
    amount: integer('amount').notNull(),
    resourceKey: varchar('resource_key', { length: 32 }).$type<ResourceKey>().notNull(),
    /** Stock the origin keeps; each leg loads only what lies above it. */
    keepAmount: integer('keep_amount').notNull().default(0),
    /** The freighters stay docked and unlocked until the Dock has room for them in flight. */
    waiting: boolean('waiting').notNull().default(false),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('transport_routes_from_station_id_idx').on(table.fromStationId),
    index('transport_routes_waiting_idx')
      .on(table.fromStationId)
      .where(sql`${table.waiting}`),
    index('transport_routes_to_station_id_idx').on(table.toStationId),
  ]
);
