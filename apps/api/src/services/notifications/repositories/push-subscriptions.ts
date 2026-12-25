import { and, desc, eq, inArray, notInArray } from 'drizzle-orm';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { pushSubscriptions } from '../../../lib/db/schema/push-subscriptions.js';
import { users } from '../../../lib/db/schema/users.js';

export type NewPushSubscription = typeof pushSubscriptions.$inferInsert;

/** An endpoint another account used in this browser changes hands. */
export async function upsertSubscription(tx: Tx, row: NewPushSubscription) {
  await tx
    .insert(pushSubscriptions)
    .values(row)
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: row });
}

export async function deleteOldestSubscriptions(tx: Tx, userId: string, keep: number) {
  const newest = tx
    .select({ endpoint: pushSubscriptions.endpoint })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId))
    .orderBy(desc(pushSubscriptions.updatedAt))
    .limit(keep);
  await tx
    .delete(pushSubscriptions)
    .where(
      and(eq(pushSubscriptions.userId, userId), notInArray(pushSubscriptions.endpoint, newest))
    );
}

/** Only of active accounts and logins that are still valid. */
export async function listSubscriptions(db: QueryDb, userIds: string[]) {
  const rows = await db
    .select({ subscription: pushSubscriptions })
    .from(pushSubscriptions)
    .innerJoin(
      users,
      and(
        eq(users.id, pushSubscriptions.userId),
        eq(users.tokenVersion, pushSubscriptions.tokenVersion),
        eq(users.status, 'active')
      )
    )
    .where(inArray(pushSubscriptions.userId, userIds));
  return rows.map((row) => row.subscription);
}

export async function deleteSubscription(db: QueryDb, endpoint: string) {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
}

export async function deleteSubscriptionsOfUser(tx: Tx, userId: string) {
  await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
}
