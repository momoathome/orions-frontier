import { and, count, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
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

export async function deleteFeedbackOfUser(tx: Tx, userId: string) {
  await tx.delete(feedback).where(eq(feedback.userId, userId));
}
