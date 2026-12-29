import { asc, desc, eq } from 'drizzle-orm';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { adminActions } from '../../../lib/db/schema/admin-actions.js';
import { users } from '../../../lib/db/schema/users.js';

export async function insertAdminAction(tx: Tx, values: typeof adminActions.$inferInsert) {
  await tx.insert(adminActions).values(values);
}

/** What admins did to the account, newest first. */
export function listAdminActions(db: QueryDb, userId: string) {
  return db
    .select({
      id: adminActions.id,
      action: adminActions.action,
      reason: adminActions.reason,
      admin: users.username,
      previousName: adminActions.previousName,
      createdAt: adminActions.createdAt,
    })
    .from(adminActions)
    .innerJoin(users, eq(users.id, adminActions.adminId))
    .where(eq(adminActions.userId, userId))
    .orderBy(desc(adminActions.createdAt), asc(adminActions.id));
}

export async function deleteAdminActionsOfUser(tx: Tx, userId: string) {
  await tx.delete(adminActions).where(eq(adminActions.userId, userId));
}
