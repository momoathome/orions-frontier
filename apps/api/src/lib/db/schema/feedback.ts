import { boolean, index, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users.js';

/** What players tell the operator. */
export const feedback = pgTable(
  'feedback',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: varchar('body', { length: 2000 }).notNull(),
    /** By email, only if the player ticked the box. */
    mayAskBack: boolean('may_ask_back').notNull(),
    createdAt: timestamp('created_at').notNull(),
    /** Null while open. */
    doneAt: timestamp('done_at'),
    /** What the operator wrote back; the player reads it in the game. */
    answer: varchar('answer', { length: 2000 }),
    answeredAt: timestamp('answered_at'),
    /** Null until the player opened the answer, and again after a changed one. */
    answerSeenAt: timestamp('answer_seen_at'),
  },
  (table) => [index('feedback_user_id_idx').on(table.userId)]
);
