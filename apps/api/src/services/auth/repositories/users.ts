import { and, between, count, eq, gt, inArray, lte, max, ne, sql } from 'drizzle-orm';
import { required } from '@orions-frontier/shared';
import { playersAndBots } from '../../../lib/db/by-owner.js';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { isDeadlock, isUniqueViolation } from '../../../lib/db/unique-violation.js';
import { apiTokens } from '../../../lib/db/schema/api-tokens.js';
import { playerActivity } from '../../../lib/db/schema/player-activity.js';
import { users } from '../../../lib/db/schema/users.js';

export type UserRow = typeof users.$inferSelect;

export async function findUser(db: QueryDb, id: string) {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return row;
}

export function listUsersByIds(db: QueryDb, ids: string[]) {
  return db
    .select({ id: users.id, name: users.username, role: users.role })
    .from(users)
    .where(inArray(users.id, ids));
}

export async function findUserForUpdate(tx: Tx, id: string) {
  const [row] = await tx.select().from(users).where(eq(users.id, id)).for('no key update');
  return row;
}

export async function findUserByEmail(db: QueryDb, email: string) {
  const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return row;
}

export async function findUserByUsername(db: QueryDb, username: string) {
  const [row] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.username}) = lower(${username})`)
    .limit(1);
  return row;
}

/** The active user an API token belongs to, while it has not expired and the password is the same. */
export async function findUserByApiToken(db: QueryDb, tokenHash: string, now: Date) {
  const [row] = await db
    .select({ user: users })
    .from(users)
    .innerJoin(
      apiTokens,
      and(eq(apiTokens.userId, users.id), eq(apiTokens.tokenVersion, users.tokenVersion))
    )
    .where(
      and(
        eq(apiTokens.tokenHash, tokenHash),
        gt(apiTokens.expiresAt, now),
        eq(users.status, 'active')
      )
    )
    .limit(1);
  return row?.user;
}

export async function hasUserWithEmail(db: QueryDb, email: string) {
  const rows = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  return rows.length > 0;
}

export async function hasUserWithUsername(db: QueryDb, username: string) {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.username}) = lower(${username})`)
    .limit(1);
  return rows.length > 0;
}

/** The new user, or undefined if a parallel signup took the username or email first. */
export async function insertUser(db: QueryDb, values: typeof users.$inferInsert) {
  const [row] = await db.insert(users).values(values).onConflictDoNothing().returning();
  return row;
}

/** The new token version, or undefined if the password changed or the account closed meanwhile. */
export async function replacePassword(
  db: QueryDb,
  id: string,
  tokenVersion: number,
  passwordHash: string
) {
  const [row] = await db
    .update(users)
    .set({ passwordHash, tokenVersion: tokenVersion + 1 })
    .where(and(eq(users.id, id), eq(users.tokenVersion, tokenVersion), eq(users.status, 'active')))
    .returning({ tokenVersion: users.tokenVersion });
  return row?.tokenVersion;
}

/**
 * False when the account closed meanwhile. Locks the row, so a deletion waits or comes first.
 * Not seen since `awayBefore` makes it an absence; of the requests of one page load only the first
 * records it, because the others wait for the lock and then find the new `lastSeenAt`.
 */
export async function touchActiveUser(
  tx: Tx,
  id: string,
  lastSeenAt: Date,
  awayBefore: Date
): Promise<boolean> {
  const wasAway = lte(users.lastSeenAt, awayBefore);
  const rows = await tx
    .update(users)
    .set({
      lastSeenAt,
      awaySince: sql`case when ${wasAway} then ${users.lastSeenAt} else ${users.awaySince} end`,
      awayUntil: sql`case when ${wasAway} then ${sql.param(lastSeenAt, users.awayUntil)} else ${users.awayUntil} end`,
    })
    .where(and(eq(users.id, id), eq(users.status, 'active')))
    .returning({ id: users.id });
  return rows.length > 0;
}

export async function updateUser(
  tx: QueryDb,
  id: string,
  values: Partial<typeof users.$inferInsert>
) {
  await tx.update(users).set(values).where(eq(users.id, id));
}

/** False if another account has the name, ignoring case. */
export async function renameUser(tx: Tx, id: string, username: string): Promise<boolean> {
  try {
    await tx.update(users).set({ username }).where(eq(users.id, id));
    return true;
  } catch (error) {
    // Two renames that swap their names wait for each other: both names are taken.
    if (isUniqueViolation(error) || isDeadlock(error)) return false;
    throw error;
  }
}

const isOpen = ne(users.status, 'inactive');

/** Accounts that are not closed. */
export async function countOpenAccounts(db: QueryDb) {
  const [row] = await db.select(playersAndBots()).from(users).where(isOpen);
  return required(row, 'account count');
}

const signupDay = sql<string>`${users.createdAt}::date::text`;
const closingDay = sql<string>`${users.updatedAt}::date::text`;

/** Players who signed up per UTC day, closed accounts included. */
export function countSignupsPerDay(db: QueryDb, from: string, to: string) {
  return db
    .select({
      day: signupDay,
      players: count(),
    })
    .from(users)
    .where(and(eq(users.role, 'player'), between(signupDay, from, to)))
    .groupBy(signupDay);
}

/**
 * Players and bots with an open account who signed up until `now`, and whether they were active on
 * any of these UTC days; bots never are.
 */
export function listOpenAccounts(
  db: QueryDb,
  { from, to, now }: { from: string; to: string; now: Date }
) {
  return db
    .select({
      id: users.id,
      role: users.role,
      createdAt: users.createdAt,
      active: sql<boolean>`count(${playerActivity.day}) > 0`,
    })
    .from(users)
    .leftJoin(
      playerActivity,
      and(eq(playerActivity.userId, users.id), between(playerActivity.day, from, to))
    )
    .where(and(ne(users.role, 'admin'), isOpen, lte(users.createdAt, now)))
    .groupBy(users.id);
}

/** The players who signed up on these UTC days and still have their account. */
export function listOpenSignups(db: QueryDb, from: string, to: string) {
  return db
    .select({ id: users.id, hidden: sql<boolean>`${users.onboardingHiddenAt} is not null` })
    .from(users)
    .where(and(eq(users.role, 'player'), isOpen, between(signupDay, from, to)));
}

/** Players who closed their account, by their last change: nothing changes a closed one. */
export async function countClosedPlayers(db: QueryDb, from: string, to: string) {
  const [row] = await db
    .select({ players: count() })
    .from(users)
    .where(
      and(eq(users.role, 'player'), eq(users.status, 'inactive'), between(closingDay, from, to))
    );
  return row?.players ?? 0;
}

/** Players whose account is not closed, or one of them, with their active days since `since`. */
export function listPlayersWithActivity(db: QueryDb, since: string, userId?: string) {
  return db
    .select({
      id: users.id,
      username: users.username,
      email: users.email,
      status: users.status,
      createdAt: users.createdAt,
      lastSeenAt: users.lastSeenAt,
      onboardingHiddenAt: users.onboardingHiddenAt,
      activeDays: count(playerActivity.day),
      lastActiveDay: max(playerActivity.day),
    })
    .from(users)
    .leftJoin(
      playerActivity,
      and(eq(playerActivity.userId, users.id), sql`${playerActivity.day} >= ${since}`)
    )
    .where(and(eq(users.role, 'player'), isOpen, userId ? eq(users.id, userId) : undefined))
    .groupBy(users.id);
}
