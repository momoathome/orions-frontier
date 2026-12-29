import type { UserRole, UserStatus } from '@orions-frontier/shared';
import { sql } from 'drizzle-orm';
import { integer, pgTable, uuid, varchar, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

// Placeholder user table for authentication
// Will be extended in later phases
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    username: varchar('username', { length: 50 }).notNull(),
    email: varchar('email', { length: 255 }).notNull().unique(),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    /** Login tokens carry it; a new password raises it and ends every other session. */
    tokenVersion: integer('token_version').notNull().default(0),
    role: varchar('role', { length: 20 }).$type<UserRole>().notNull().default('player'),
    status: varchar('status', { length: 20 }).$type<UserStatus>().notNull().default('active'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
    attackProtectionBrokenAt: timestamp('attack_protection_broken_at'),
    /** Renewed protection after a restart; the first 24h are counted from createdAt. */
    protectedUntil: timestamp('protected_until'),
    /** Throttled on authenticated requests; drives founder succession. */
    lastSeenAt: timestamp('last_seen_at'),
    /** The latest absence, for the return report; kept until the next one. */
    awaySince: timestamp('away_since'),
    awayUntil: timestamp('away_until'),
    /** Start of the join cooldown after leaving or being removed from an alliance. */
    allianceLeftAt: timestamp('alliance_left_at'),
    /** Set when the player hides the beginner missions. */
    onboardingHiddenAt: timestamp('onboarding_hidden_at'),
  },
  // Bob and bob are one name.
  (table) => [uniqueIndex('users_username_lower_unique').on(sql`lower(${table.username})`)]
);
