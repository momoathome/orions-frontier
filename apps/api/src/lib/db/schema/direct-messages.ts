import { sql } from 'drizzle-orm';
import { check, index, pgTable, primaryKey, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users.js';

/** One private message; a conversation is the pair of both players, not a row of its own. */
export const directMessages = pgTable(
  'direct_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    recipientId: uuid('recipient_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: varchar('body', { length: 2000 }).notNull(),
    createdAt: timestamp('created_at').notNull(),
    /** Null while the recipient has not opened the conversation. */
    readAt: timestamp('read_at'),
  },
  (table) => [
    index('direct_messages_unread_idx').on(table.recipientId, table.readAt),
    index('direct_messages_pair_idx').on(
      sql`least(${table.senderId}, ${table.recipientId})`,
      sql`greatest(${table.senderId}, ${table.recipientId})`,
      table.createdAt.desc()
    ),
    check('direct_messages_not_self', sql`${table.senderId} <> ${table.recipientId}`),
  ]
);

/** The blocker no longer sees the blocked player's messages, and the blocked player cannot write. */
export const userBlocks = pgTable(
  'user_blocks',
  {
    blockerId: uuid('blocker_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: uuid('blocked_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.blockerId, table.blockedId] }),
    check('user_blocks_not_self', sql`${table.blockerId} <> ${table.blockedId}`),
  ]
);
