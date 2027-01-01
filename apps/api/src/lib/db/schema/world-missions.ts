import type { ResourceMap, WorldMissionStatus, WorldMissionType } from '@orions-frontier/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { spawnSlots } from './spawn-slots.js';
import { stations } from './stations.js';
import { users } from './users.js';

export const worldMissions = pgTable(
  'world_missions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    originStationId: uuid('origin_station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    /** `voyager` for an expedition's drone, else the ship key. */
    spacecraftKey: varchar('spacecraft_key', { length: 64 }).notNull(),
    missionType: varchar('mission_type', { length: 16 }).$type<WorldMissionType>().notNull(),
    targetSectorX: integer('target_sector_x').notNull(),
    targetSectorY: integer('target_sector_y').notNull(),
    targetX: doublePrecision('target_x'),
    targetY: doublePrecision('target_y'),
    colonyName: varchar('colony_name', { length: 128 }),
    /** The slot a colonization reserves while it travels. */
    targetSlotId: uuid('target_slot_id').references(() => spawnSlots.id, { onDelete: 'set null' }),
    /** Resources a settler carries; the colony's first stock. */
    cargo: jsonb('cargo').$type<ResourceMap>(),
    departedAt: timestamp('departed_at').notNull(),
    arrivesAt: timestamp('arrives_at').notNull(),
    /** Flew at warp speed. */
    warp: boolean('warp').notNull().default(false),
    /** Drones only: when the account's drone price is back at its base after this launch. */
    dronePriceBaseAt: timestamp('drone_price_base_at'),
    status: varchar('status', { length: 16 })
      .$type<WorldMissionStatus>()
      .notNull()
      .default('traveling'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    /** Failed completion attempts; each one pushes `retryAt` further out. */
    settleFailures: integer('settle_failures').notNull().default(0),
    retryAt: timestamp('retry_at'),
  },
  (table) => [
    index('world_missions_due_idx').on(table.status, table.arrivesAt),
    index('world_missions_user_id_idx').on(table.userId),
    uniqueIndex('world_missions_traveling_slot_unique')
      .on(table.targetSlotId)
      .where(sql`${table.status} = 'traveling'`),
  ]
);
