import { and, asc, eq, gt, lte, ne, or } from 'drizzle-orm';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { apiTokens } from '../../../lib/db/schema/api-tokens.js';
import { users } from '../../../lib/db/schema/users.js';

export type ApiTokenRow = typeof apiTokens.$inferSelect;

/** Only tokens that still work, oldest first. */
export async function listValidApiTokens(db: QueryDb, userId: string, now: Date) {
  const rows = await db
    .select({ token: apiTokens })
    .from(apiTokens)
    .innerJoin(
      users,
      and(eq(users.id, apiTokens.userId), eq(users.tokenVersion, apiTokens.tokenVersion))
    )
    .where(and(eq(apiTokens.userId, userId), gt(apiTokens.expiresAt, now)))
    .orderBy(asc(apiTokens.createdAt), asc(apiTokens.id));
  return rows.map((row) => row.token);
}

export async function insertApiToken(tx: Tx, values: typeof apiTokens.$inferInsert) {
  const [row] = await tx.insert(apiTokens).values(values).returning();
  return row;
}

/** Expired tokens and those from before the last password change. */
export async function deleteOutdatedApiTokens(
  tx: Tx,
  userId: string,
  tokenVersion: number,
  now: Date
) {
  await tx
    .delete(apiTokens)
    .where(
      and(
        eq(apiTokens.userId, userId),
        or(ne(apiTokens.tokenVersion, tokenVersion), lte(apiTokens.expiresAt, now))
      )
    );
}

/** False if the user has no such token. */
export async function deleteApiToken(db: QueryDb, userId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(apiTokens)
    .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId)))
    .returning({ id: apiTokens.id });
  return rows.length > 0;
}

export async function deleteApiTokensOfUser(tx: Tx, userId: string) {
  await tx.delete(apiTokens).where(eq(apiTokens.userId, userId));
}
