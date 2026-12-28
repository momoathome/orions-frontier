import { and, eq, gt, sql } from 'drizzle-orm';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { apiTokens } from '../../../lib/db/schema/api-tokens.js';
import { users } from '../../../lib/db/schema/users.js';

export type UserRow = typeof users.$inferSelect;

export async function findUser(db: QueryDb, id: string) {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return row;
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

/** False when the account closed meanwhile. Locks the row, so a deletion waits or comes first. */
export async function touchActiveUser(tx: Tx, id: string, lastSeenAt: Date): Promise<boolean> {
  const rows = await tx
    .update(users)
    .set({ lastSeenAt })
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
