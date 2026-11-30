import type { AllianceRequestKind, AllianceRole } from '@orions-frontier/shared';
import { and, asc, count, desc, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import {
  allianceMembers,
  alliancePosts,
  allianceRequests,
  alliances,
} from '../../../lib/db/schema/alliances.js';
import { users } from '../../../lib/db/schema/users.js';

export type AllianceRow = typeof alliances.$inferSelect;
export type AllianceRequestRow = typeof allianceRequests.$inferSelect;

/** The new alliance, or undefined if the tag or name is taken (regardless of case). */
export async function insertAlliance(tx: Tx, values: typeof alliances.$inferInsert) {
  const [row] = await tx.insert(alliances).values(values).onConflictDoNothing().returning();
  return row;
}

export async function findAlliance(db: QueryDb, id: string) {
  const [row] = await db.select().from(alliances).where(eq(alliances.id, id)).limit(1);
  return row;
}

export async function findAllianceForUpdate(tx: Tx, id: string) {
  const [row] = await tx.select().from(alliances).where(eq(alliances.id, id)).for('update');
  return row;
}

/** Undefined if the new tag or name belongs to another alliance. */
export async function updateAlliance(
  tx: Tx,
  id: string,
  values: Partial<Pick<AllianceRow, 'tag' | 'name' | 'description' | 'lastCircularAt'>>
) {
  const [row] = await tx
    .update(alliances)
    .set(values)
    .where(eq(alliances.id, id))
    .returning()
    .catch((error: unknown) => {
      if (isUniqueViolation(error)) return [];
      throw error;
    });
  return row;
}

// Drizzle wraps driver errors; the Postgres code sits on the error or its cause.
const pgCode = (error: unknown): unknown =>
  typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
const isUniqueViolation = (error: unknown): boolean =>
  pgCode(error) === '23505' ||
  (typeof error === 'object' &&
    error !== null &&
    'cause' in error &&
    pgCode(error.cause) === '23505');

export async function deleteAlliance(tx: Tx, id: string) {
  await tx.delete(alliances).where(eq(alliances.id, id));
}

export function listAlliancesWithMemberCount(db: QueryDb) {
  return db
    .select({
      id: alliances.id,
      tag: alliances.tag,
      name: alliances.name,
      memberCount: count(allianceMembers.userId),
    })
    .from(alliances)
    .leftJoin(allianceMembers, eq(allianceMembers.allianceId, alliances.id))
    .groupBy(alliances.id)
    .orderBy(asc(alliances.tag));
}

export async function findMembership(db: QueryDb, userId: string) {
  const [row] = await db
    .select()
    .from(allianceMembers)
    .where(eq(allianceMembers.userId, userId))
    .limit(1);
  return row;
}

/** Members with name and last activity, founder first, then officers, then by join date. */
export function listMembers(db: QueryDb, allianceId: string) {
  return db
    .select({
      userId: allianceMembers.userId,
      username: users.username,
      role: allianceMembers.role,
      joinedAt: allianceMembers.joinedAt,
      lastSeenAt: sql<Date>`coalesce(${users.lastSeenAt}, ${users.createdAt})`.mapWith(
        (value: string | Date) => new Date(value)
      ),
    })
    .from(allianceMembers)
    .innerJoin(users, eq(users.id, allianceMembers.userId))
    .where(eq(allianceMembers.allianceId, allianceId))
    .orderBy(
      sql`case ${allianceMembers.role} when 'founder' then 0 when 'officer' then 1 else 2 end`,
      asc(allianceMembers.joinedAt),
      asc(allianceMembers.userId)
    );
}

export async function countMembers(db: QueryDb, allianceId: string) {
  const [row] = await db
    .select({ value: count() })
    .from(allianceMembers)
    .where(eq(allianceMembers.allianceId, allianceId));
  return row?.value ?? 0;
}

export async function insertMember(
  tx: Tx,
  values: { userId: string; allianceId: string; role: AllianceRole; joinedAt: Date }
) {
  await tx.insert(allianceMembers).values(values);
}

export async function setMemberRole(tx: Tx, userId: string, role: AllianceRole) {
  await tx.update(allianceMembers).set({ role }).where(eq(allianceMembers.userId, userId));
}

export async function deleteMember(tx: Tx, userId: string) {
  await tx.delete(allianceMembers).where(eq(allianceMembers.userId, userId));
}

export function listTagsByUserIds(db: QueryDb, userIds: string[]) {
  if (userIds.length === 0) return Promise.resolve([]);
  return db
    .select({
      userId: allianceMembers.userId,
      allianceId: alliances.id,
      tag: alliances.tag,
      name: alliances.name,
    })
    .from(allianceMembers)
    .innerJoin(alliances, eq(alliances.id, allianceMembers.allianceId))
    .where(inArray(allianceMembers.userId, userIds));
}

/**
 * Inserts the request, replacing an expired one for the same pair. Undefined if an open request
 * for that pair already exists.
 */
export async function upsertRequest(
  tx: Tx,
  values: {
    allianceId: string;
    userId: string;
    kind: AllianceRequestKind;
    message: string;
    createdAt: Date;
    expiresAt: Date;
  }
) {
  const [row] = await tx
    .insert(allianceRequests)
    .values(values)
    .onConflictDoUpdate({
      target: [allianceRequests.allianceId, allianceRequests.userId],
      set: values,
      setWhere: lt(allianceRequests.expiresAt, values.createdAt),
    })
    .returning();
  return row;
}

export async function findRequest(db: QueryDb, id: string) {
  const [row] = await db
    .select()
    .from(allianceRequests)
    .where(eq(allianceRequests.id, id))
    .limit(1);
  return row;
}

export async function deleteRequest(tx: Tx, id: string) {
  await tx.delete(allianceRequests).where(eq(allianceRequests.id, id));
}

export async function deleteRequestsOfUser(tx: Tx, userId: string) {
  await tx.delete(allianceRequests).where(eq(allianceRequests.userId, userId));
}

const requestColumns = {
  id: allianceRequests.id,
  kind: allianceRequests.kind,
  allianceId: allianceRequests.allianceId,
  allianceTag: alliances.tag,
  allianceName: alliances.name,
  userId: allianceRequests.userId,
  username: users.username,
  message: allianceRequests.message,
  createdAt: allianceRequests.createdAt,
  expiresAt: allianceRequests.expiresAt,
};

/** Open requests of a player and, when given, of an alliance; expired ones are left out. */
export function listOpenRequests(
  db: QueryDb,
  filter: { userId: string; allianceId?: string },
  now: Date
) {
  const owner = filter.allianceId
    ? sql`(${allianceRequests.userId} = ${filter.userId} or ${allianceRequests.allianceId} = ${filter.allianceId})`
    : eq(allianceRequests.userId, filter.userId);
  return db
    .select(requestColumns)
    .from(allianceRequests)
    .innerJoin(alliances, eq(alliances.id, allianceRequests.allianceId))
    .innerJoin(users, eq(users.id, allianceRequests.userId))
    .where(and(owner, gt(allianceRequests.expiresAt, now)))
    .orderBy(asc(allianceRequests.createdAt), asc(allianceRequests.id));
}

export async function insertPost(tx: Tx, values: typeof alliancePosts.$inferInsert) {
  await tx.insert(alliancePosts).values(values);
}

/** Deletes all but the newest `keep` posts of the alliance. */
export async function prunePosts(tx: Tx, allianceId: string, keep: number) {
  const newest = tx
    .select({ id: alliancePosts.id })
    .from(alliancePosts)
    .where(eq(alliancePosts.allianceId, allianceId))
    .orderBy(desc(alliancePosts.createdAt), desc(alliancePosts.id))
    .limit(keep);
  await tx
    .delete(alliancePosts)
    .where(
      and(eq(alliancePosts.allianceId, allianceId), sql`${alliancePosts.id} not in (${newest})`)
    );
}

/** Newest first, with the author's name. */
export function listPosts(db: QueryDb, allianceId: string, limit: number) {
  return db
    .select({
      id: alliancePosts.id,
      userId: alliancePosts.userId,
      username: users.username,
      body: alliancePosts.body,
      circular: alliancePosts.circular,
      createdAt: alliancePosts.createdAt,
    })
    .from(alliancePosts)
    .innerJoin(users, eq(users.id, alliancePosts.userId))
    .where(eq(alliancePosts.allianceId, allianceId))
    .orderBy(desc(alliancePosts.createdAt), desc(alliancePosts.id))
    .limit(limit);
}

export async function findPost(db: QueryDb, id: string) {
  const [row] = await db.select().from(alliancePosts).where(eq(alliancePosts.id, id)).limit(1);
  return row;
}

export async function deletePost(tx: Tx, id: string) {
  await tx.delete(alliancePosts).where(eq(alliancePosts.id, id));
}
