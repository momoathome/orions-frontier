import { asc, count, desc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { adminActions } from '../../../lib/db/schema/admin-actions.js';
import { stations } from '../../../lib/db/schema/stations.js';
import { users } from '../../../lib/db/schema/users.js';

export async function insertAdminAction(tx: Tx, values: typeof adminActions.$inferInsert) {
  await tx.insert(adminActions).values(values);
}

/** An account with its stations and memberships, an alliance, or one page of everything. */
export type ActionLogScope =
  { userId: string } | { allianceId: string } | { limit: number; offset: number };

/** What admins did, newest first. */
export function listAdminActions(db: QueryDb, of: ActionLogScope) {
  const admins = alias(users, 'admins');
  const rows = db
    .select({
      id: adminActions.id,
      action: adminActions.action,
      reason: adminActions.reason,
      admin: admins.username,
      station: stations.name,
      alliance: adminActions.alliance,
      allianceId: adminActions.allianceId,
      player: { id: users.id, name: users.username, role: users.role },
      previousName: adminActions.previousName,
      previousX: adminActions.previousX,
      previousY: adminActions.previousY,
      granted: adminActions.granted,
      change: adminActions.change,
      flight: adminActions.flight,
      createdAt: adminActions.createdAt,
    })
    .from(adminActions)
    .innerJoin(admins, eq(admins.id, adminActions.adminId))
    .leftJoin(users, eq(users.id, adminActions.userId))
    .leftJoin(stations, eq(stations.id, adminActions.stationId))
    .where(
      'userId' in of
        ? eq(adminActions.userId, of.userId)
        : 'allianceId' in of
          ? eq(adminActions.allianceId, of.allianceId)
          : undefined
    )
    .orderBy(desc(adminActions.createdAt), asc(adminActions.id))
    .$dynamic();
  return 'limit' in of ? rows.limit(of.limit).offset(of.offset) : rows;
}

export async function countAdminActions(db: QueryDb) {
  const [row] = await db.select({ actions: count() }).from(adminActions);
  return row?.actions ?? 0;
}

export async function deleteAdminActionsOfUser(tx: Tx, userId: string) {
  await tx.delete(adminActions).where(eq(adminActions.userId, userId));
}
