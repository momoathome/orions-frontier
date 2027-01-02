import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgTable, smallint, timestamp } from 'drizzle-orm/pg-core';

/** One row, written by the migration: how new bots arrive. The operator changes it. */
export const botSettings = pgTable(
  'bot_settings',
  {
    id: smallint('id').primaryKey().default(1),
    enabled: boolean('enabled').notNull().default(true),
    intervalMinutes: integer('interval_minutes').notNull().default(720),
    /** Percent of the arrivals that settle near active players; the others go anywhere. */
    nearPlayersShare: integer('near_players_share').notNull().default(75),
    maxBots: integer('max_bots').notNull().default(100),
    weakShare: integer('weak_share').notNull().default(60),
    evenShare: integer('even_share').notNull().default(30),
    strongShare: integer('strong_share').notNull().default(10),
    /** Number of the last arrival; names it and seeds its draw. */
    arrivals: integer('arrivals').notNull().default(0),
    /** Null until the next tick sets it: one interval from then. */
    nextArrivalAt: timestamp('next_arrival_at'),
  },
  (table) => [check('bot_settings_single_row', sql`${table.id} = 1`)]
);
