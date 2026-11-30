import type {
  AllianceRelationKind,
  AllianceRequestKind,
  AllianceRole,
} from '@orions-frontier/shared';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  pgSequence,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './users.js';

export const allianceCoverageVersionSeq = pgSequence('alliance_coverage_version_seq');

export const alliances = pgTable(
  'alliances',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tag: varchar('tag', { length: 5 }).notNull(),
    name: varchar('name', { length: 32 }).notNull(),
    description: varchar('description', { length: 2000 }).notNull().default(''),
    createdAt: timestamp('created_at').notNull(),
    lastCircularAt: timestamp('last_circular_at'),
    /** Changes whenever the members' shared scanner coverage changes; keys the radar cache. */
    coverageVersion: bigint('coverage_version', { mode: 'number' }).notNull().default(0),
  },
  (table) => [
    uniqueIndex('alliances_tag_lower_unique').on(sql`lower(${table.tag})`),
    uniqueIndex('alliances_name_lower_unique').on(sql`lower(${table.name})`),
  ]
);

export const allianceMembers = pgTable(
  'alliance_members',
  {
    /** Primary key: a player belongs to at most one alliance. */
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    allianceId: uuid('alliance_id')
      .notNull()
      .references(() => alliances.id, { onDelete: 'cascade' }),
    role: varchar('role', { length: 16 }).$type<AllianceRole>().notNull(),
    joinedAt: timestamp('joined_at').notNull(),
  },
  (table) => [
    index('alliance_members_alliance_idx').on(table.allianceId),
    uniqueIndex('alliance_members_one_founder')
      .on(table.allianceId)
      .where(sql`${table.role} = 'founder'`),
  ]
);

export const allianceRequests = pgTable(
  'alliance_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    allianceId: uuid('alliance_id')
      .notNull()
      .references(() => alliances.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 16 }).$type<AllianceRequestKind>().notNull(),
    message: varchar('message', { length: 500 }).notNull().default(''),
    createdAt: timestamp('created_at').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
  },
  (table) => [
    uniqueIndex('alliance_requests_alliance_user_unique').on(table.allianceId, table.userId),
    index('alliance_requests_user_idx').on(table.userId),
  ]
);

export const alliancePosts = pgTable(
  'alliance_posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    allianceId: uuid('alliance_id')
      .notNull()
      .references(() => alliances.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: varchar('body', { length: 2000 }).notNull(),
    circular: boolean('circular').notNull().default(false),
    createdAt: timestamp('created_at').notNull(),
  },
  (table) => [
    index('alliance_posts_alliance_created_idx').on(table.allianceId, table.createdAt.desc()),
  ]
);

/** Diplomacy between two alliances, one row per pair with `allianceA < allianceB`. */
export const allianceRelations = pgTable(
  'alliance_relations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    allianceA: uuid('alliance_a')
      .notNull()
      .references(() => alliances.id, { onDelete: 'cascade' }),
    allianceB: uuid('alliance_b')
      .notNull()
      .references(() => alliances.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 8 }).$type<AllianceRelationKind>().notNull(),
    status: varchar('status', { length: 8 }).$type<'proposed' | 'active'>().notNull(),
    proposedBy: uuid('proposed_by')
      .notNull()
      .references(() => alliances.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('alliance_relations_pair_unique').on(table.allianceA, table.allianceB),
    index('alliance_relations_b_idx').on(table.allianceB),
    check('alliance_relations_ordered', sql`${table.allianceA} < ${table.allianceB}`),
  ]
);
