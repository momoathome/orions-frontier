import { index, integer, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users.js';

/** Read-only access for a player's tools; the token itself is shown once and never stored. */
export const apiTokens = pgTable(
  'api_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 50 }).notNull(),
    /** SHA-256 as hex; enough for a random token, which nobody can guess from a word list. */
    tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
    /** Of the account when it was made; a new password ends API tokens like every session. */
    tokenVersion: integer('token_version').notNull(),
    createdAt: timestamp('created_at').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
  },
  (table) => [index('api_tokens_user_idx').on(table.userId)]
);
