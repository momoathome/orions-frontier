import type {
  BombTarget,
  CombatReport,
  CombatScouting,
  LostLevels,
  ResourceMap,
} from '@orions-frontier/shared';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { spacecraftTrips } from './spacecraft-trips.js';
import { stations } from './stations.js';
import { users } from './users.js';

export const combatMissions = pgTable(
  'combat_missions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    attackerStationId: uuid('attacker_station_id')
      .notNull()
      .references(() => stations.id),
    defenderStationId: uuid('defender_station_id')
      .notNull()
      .references(() => stations.id),
    outboundTripId: uuid('outbound_trip_id')
      .notNull()
      .references(() => spacecraftTrips.id),
    returnTripId: uuid('return_trip_id').references(() => spacecraftTrips.id),
    /** Sent fleet as { spacecraftKey: amount }; attackerAmount is its total. */
    attackerFleet: jsonb('attacker_fleet').$type<Record<string, number>>().notNull(),
    /** Surviving ships per key, set when the battle resolves. */
    attackerSurvivors: jsonb('attacker_survivors').$type<Record<string, number>>(),
    /** Attack per ship type with the research of the battle; null before it and for older missions. */
    attackerShipAttack: jsonb('attacker_ship_attack').$type<Record<string, number>>(),
    attackerAmount: integer('attacker_amount').notNull(),
    attackerLosses: integer('attacker_losses').notNull().default(0),
    defenderLosses: integer('defender_losses').notNull().default(0),
    /** Destroyed defending ships per key; null before the battle and for older missions. */
    defenderShipLosses: jsonb('defender_ship_losses').$type<Record<string, number>>(),
    winner: varchar('winner', { length: 16 }).$type<'attacker' | 'defender'>(),
    loot: jsonb('loot').$type<ResourceMap>(),
    /** Integrity the lost building levels cost; earlier attacks took it directly. */
    integrityDamage: integer('integrity_damage').notNull().default(0),
    /** Defender integrity after this wave; null when no battle took place. */
    defenderIntegrity: integer('defender_integrity'),
    /** Whether the Core was protected after the hit; null without one. */
    coreProtected: boolean('core_protected'),
    stationDestroyed: boolean('station_destroyed').notNull().default(false),
    /** What the bombers aim at, chosen at launch; null without bombers and for earlier attacks. */
    bombTarget: varchar('bomb_target', { length: 32 }).$type<BombTarget>(),
    /** Levels the hit took; null without one. Exact levels and leftover are for the defender only. */
    levelsLost: jsonb('levels_lost').$type<LostLevels>(),
    leftoverDamage: integer('leftover_damage'),
    /** Surviving bombers Point Defense took before they hit; part of the attacker's losses. */
    bombersShotDown: integer('bombers_shot_down').notNull().default(0),
    /** What the wave met at the target; the attacker only learns it with survivors. */
    scouting: jsonb('scouting').$type<CombatScouting>(),
    status: varchar('status', { length: 16 })
      .$type<CombatReport['status']>()
      .notNull()
      .default('traveling'),
    resolvedAt: timestamp('resolved_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('combat_missions_outbound_trip_unique').on(table.outboundTripId),
    uniqueIndex('combat_missions_return_trip_unique').on(table.returnTripId),
    index('combat_missions_user_id_idx').on(table.userId),
    index('combat_missions_status_idx').on(table.status),
  ]
);

/**
 * A fleet sent to defend another own or an allied station. Its ships stay locked in the home station's fleet rows
 * (they count for the owner, not the host) until the return leg releases them; `tripId` is the
 * current leg, null while stationed.
 */
export const stationGarrisons = pgTable(
  'station_garrisons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    homeStationId: uuid('home_station_id')
      .notNull()
      .references(() => stations.id),
    hostStationId: uuid('host_station_id')
      .notNull()
      .references(() => stations.id),
    fleet: jsonb('fleet').$type<Record<string, number>>().notNull(),
    status: varchar('status', { length: 16 })
      .$type<'outbound' | 'stationed' | 'returning'>()
      .notNull(),
    tripId: uuid('trip_id').references(() => spacecraftTrips.id),
    createdAt: timestamp('created_at').notNull(),
  },
  (table) => [
    index('station_garrisons_host_idx').on(table.hostStationId),
    index('station_garrisons_owner_idx').on(table.ownerUserId),
    index('station_garrisons_home_idx').on(table.homeStationId),
    uniqueIndex('station_garrisons_trip_unique').on(table.tripId),
  ]
);
