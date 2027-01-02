import { and, count, desc, eq, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import type { FeedbackState } from '@orions-frontier/shared';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { feedback } from '../../../lib/db/schema/feedback.js';
import { users } from '../../../lib/db/schema/users.js';

/** False when the account is not active. The same lock strength as a deletion takes. */
export async function lockActiveUser(tx: Tx, userId: string): Promise<boolean> {
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.status, 'active')))
    .for('no key update');
  return rows.length > 0;
}

export async function insertFeedback(tx: Tx, values: typeof feedback.$inferInsert) {
  await tx.insert(feedback).values(values);
}

export interface FeedbackFilter {
  state?: FeedbackState | undefined;
  playerId?: string | undefined;
}
const matches = ({ state, playerId }: FeedbackFilter) =>
  and(
    state && (state === 'open' ? isNull(feedback.doneAt) : isNotNull(feedback.doneAt)),
    playerId ? eq(feedback.userId, playerId) : undefined
  );

export async function countFeedback(db: QueryDb, filter: FeedbackFilter) {
  const [row] = await db.select({ messages: count() }).from(feedback).where(matches(filter));
  return row?.messages ?? 0;
}

/** Newest first, with the author. */
export function listFeedback(
  db: QueryDb,
  { limit, offset, ...filter }: FeedbackFilter & { limit: number; offset: number }
) {
  return db
    .select({
      id: feedback.id,
      author: { id: users.id, name: users.username, role: users.role, status: users.status },
      body: feedback.body,
      mayAskBack: feedback.mayAskBack,
      createdAt: feedback.createdAt,
      doneAt: feedback.doneAt,
      answer: feedback.answer,
      answeredAt: feedback.answeredAt,
      answerSeenAt: feedback.answerSeenAt,
    })
    .from(feedback)
    .innerJoin(users, eq(users.id, feedback.userId))
    .where(matches(filter))
    .orderBy(desc(feedback.createdAt), desc(feedback.id))
    .limit(limit)
    .offset(offset);
}

/** Marks a message done, keeping the first time, or open again with null; false if there is none. */
export async function updateFeedbackDone(
  db: QueryDb,
  id: string,
  doneAt: Date | null
): Promise<boolean> {
  const rows = await db
    .update(feedback)
    .set({
      doneAt: doneAt && sql`coalesce(${feedback.doneAt}, ${doneAt.toISOString()}::timestamp)`,
    })
    .where(eq(feedback.id, id))
    .returning({ id: feedback.id });
  return rows.length > 0;
}

/** Messages of one player, the newest event of each first, so an answer to an old one is on top. */
export const listFeedbackOfUser = (db: QueryDb, userId: string, limit: number) =>
  db
    .select()
    .from(feedback)
    .where(eq(feedback.userId, userId))
    .orderBy(desc(sql`coalesce(${feedback.answeredAt}, ${feedback.createdAt})`), desc(feedback.id))
    .limit(limit);

/** An answered message is done; the author, or undefined if there is no such message. */
export async function updateFeedbackAnswer(
  db: QueryDb,
  id: string,
  answer: string,
  now: Date
): Promise<string | undefined> {
  const [row] = await db
    .update(feedback)
    .set({
      answer,
      answeredAt: now,
      answerSeenAt: null,
      doneAt: sql`coalesce(${feedback.doneAt}, ${now.toISOString()}::timestamp)`,
    })
    .where(eq(feedback.id, id))
    .returning({ userId: feedback.userId });
  return row?.userId;
}

export async function updateAnswersSeen(db: QueryDb, userId: string, until: Date, now: Date) {
  await db
    .update(feedback)
    .set({ answerSeenAt: now })
    .where(
      and(
        eq(feedback.userId, userId),
        isNull(feedback.answerSeenAt),
        lte(feedback.answeredAt, until)
      )
    );
}

export async function deleteFeedbackOfUser(tx: Tx, userId: string) {
  await tx.delete(feedback).where(eq(feedback.userId, userId));
}
