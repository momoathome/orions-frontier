import { asc, desc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { adminActions } from '../../../lib/db/schema/admin-actions.js';
import { stations } from '../../../lib/db/schema/stations.js';
import { users } from '../../../lib/db/schema/users.js';

export async function insertAdminAction(tx: Tx, values: typeof adminActions.$inferInsert) {
  await tx.insert(adminActions).values(values);
}

/** What admins did to the account, its stations and memberships, or to the alliance; newest first. */
export function listAdminActions(db: QueryDb, of: { userId: string } | { allianceId: string }) {
  const admins = alias(users, 'admins');
  return db
    .select({
      id: adminActions.id,
      action: adminActions.action,
      reason: adminActions.reason,
      admin: admins.username,
      station: stations.name,
      alliance: adminActions.alliance,
      player: users.username,
      previousName: adminActions.previousName,
      previousX: adminActions.previousX,
      previousY: adminActions.previousY,
      granted: adminActions.granted,
      createdAt: adminActions.createdAt,
    })
    .from(adminActions)
    .innerJoin(admins, eq(admins.id, adminActions.adminId))
    .leftJoin(users, eq(users.id, adminActions.userId))
    .leftJoin(stations, eq(stations.id, adminActions.stationId))
    .where(
      'userId' in of
        ? eq(adminActions.userId, of.userId)
        : eq(adminActions.allianceId, of.allianceId)
    )
    .orderBy(desc(adminActions.createdAt), asc(adminActions.id));
}

export async function deleteAdminActionsOfUser(tx: Tx, userId: string) {
  await tx.delete(adminActions).where(eq(adminActions.userId, userId));
}
