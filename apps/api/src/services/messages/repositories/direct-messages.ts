import { and, count, desc, eq, isNull, lt, notExists, or, type SQLWrapper, sql } from 'drizzle-orm';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { directMessages, userBlocks } from '../../../lib/db/schema/direct-messages.js';
import { users } from '../../../lib/db/schema/users.js';

const pair = (a: string, b: string) =>
  or(
    and(eq(directMessages.senderId, a), eq(directMessages.recipientId, b)),
    and(eq(directMessages.senderId, b), eq(directMessages.recipientId, a))
  );

/** True when `blockerId` blocks the given user column or id. */
const blockedBy = (db: QueryDb, blockerId: string, blocked: string | SQLWrapper) =>
  db
    .select({ one: sql`1` })
    .from(userBlocks)
    .where(and(eq(userBlocks.blockerId, blockerId), eq(userBlocks.blockedId, blocked)));

export async function insertMessage(tx: Tx, values: typeof directMessages.$inferInsert) {
  const [row] = await tx.insert(directMessages).values(values).returning();
  if (!row) throw new Error('Insert returned no message');
  return row;
}

/** Deletes all but the newest `keep` messages of the pair. */
export async function pruneConversation(tx: Tx, a: string, b: string, keep: number) {
  const newest = tx
    .select({ id: directMessages.id })
    .from(directMessages)
    .where(pair(a, b))
    .orderBy(desc(directMessages.createdAt), desc(directMessages.id))
    .limit(keep);
  await tx
    .delete(directMessages)
    .where(and(pair(a, b), sql`${directMessages.id} not in (${newest})`));
}

/** Newest first; `before` pages to older messages. */
export function listConversationMessages(
  db: QueryDb,
  userId: string,
  otherId: string,
  limit: number,
  before?: Date
) {
  return db
    .select()
    .from(directMessages)
    .where(and(pair(userId, otherId), before ? lt(directMessages.createdAt, before) : undefined))
    .orderBy(desc(directMessages.createdAt), desc(directMessages.id))
    .limit(limit);
}

// The pair, not the partner: DISTINCT ON must repeat ORDER BY exactly, and a bound user id would not.
const low = sql`least(${directMessages.senderId}, ${directMessages.recipientId})`;
const high = sql`greatest(${directMessages.senderId}, ${directMessages.recipientId})`;

/** The newest message per conversation partner, leaving out players the user blocks. */
export function listLatestPerPartner(db: QueryDb, userId: string) {
  const partner = sql<string>`case when ${directMessages.senderId} = ${userId} then ${directMessages.recipientId} else ${directMessages.senderId} end`;
  return db
    .selectDistinctOn([low, high], {
      partnerId: partner,
      username: users.username,
      senderId: directMessages.senderId,
      body: directMessages.body,
      createdAt: directMessages.createdAt,
    })
    .from(directMessages)
    .innerJoin(users, sql`${users.id} = ${partner}`)
    .where(
      and(
        or(eq(directMessages.senderId, userId), eq(directMessages.recipientId, userId)),
        notExists(blockedBy(db, userId, partner))
      )
    )
    .orderBy(low, high, desc(directMessages.createdAt), desc(directMessages.id));
}

/** Unread messages to the user per sender, leaving out players the user blocks. */
export function countUnreadBySender(db: QueryDb, userId: string) {
  return db
    .select({ senderId: directMessages.senderId, unread: count() })
    .from(directMessages)
    .where(
      and(
        eq(directMessages.recipientId, userId),
        isNull(directMessages.readAt),
        notExists(blockedBy(db, userId, directMessages.senderId))
      )
    )
    .groupBy(directMessages.senderId);
}

export async function markConversationRead(
  tx: QueryDb,
  userId: string,
  otherId: string,
  now: Date
) {
  await tx
    .update(directMessages)
    .set({ readAt: now })
    .where(
      and(
        eq(directMessages.recipientId, userId),
        eq(directMessages.senderId, otherId),
        isNull(directMessages.readAt)
      )
    );
}

export async function isBlocked(db: QueryDb, blockerId: string, blockedId: string) {
  const rows = await blockedBy(db, blockerId, blockedId).limit(1);
  return rows.length > 0;
}

export async function insertBlock(db: QueryDb, blockerId: string, blockedId: string, now: Date) {
  await db
    .insert(userBlocks)
    .values({ blockerId, blockedId, createdAt: now })
    .onConflictDoNothing();
}

export async function deleteBlock(db: QueryDb, blockerId: string, blockedId: string) {
  await db
    .delete(userBlocks)
    .where(and(eq(userBlocks.blockerId, blockerId), eq(userBlocks.blockedId, blockedId)));
}

/** Newest block first, with the blocked player's name. */
export function listBlocks(db: QueryDb, blockerId: string) {
  return db
    .select({ userId: userBlocks.blockedId, username: users.username, since: userBlocks.createdAt })
    .from(userBlocks)
    .innerJoin(users, eq(users.id, userBlocks.blockedId))
    .where(eq(userBlocks.blockerId, blockerId))
    .orderBy(desc(userBlocks.createdAt));
}

/** Every message the user sent or received, and blocks in both directions. */
export async function deleteMessagesOfUser(tx: Tx, userId: string) {
  await tx
    .delete(directMessages)
    .where(or(eq(directMessages.senderId, userId), eq(directMessages.recipientId, userId)));
  await tx
    .delete(userBlocks)
    .where(or(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, userId)));
}
