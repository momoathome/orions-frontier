import { and, asc, eq, gt, gte, inArray, isNotNull, isNull, or } from 'drizzle-orm';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { userContracts } from '../../../lib/db/schema/user-contracts.js';

export type ContractRow = typeof userContracts.$inferSelect;
export type NewContract = typeof userContracts.$inferInsert;

const running = and(
  isNotNull(userContracts.acceptedAt),
  isNull(userContracts.completedAt),
  isNull(userContracts.returnedAt)
);

/** In a fixed order, so two settlements cannot block each other. */
export function listRunningContractsForUpdate(tx: Tx, userIds: string[], at: Date) {
  return tx
    .select()
    .from(userContracts)
    .where(and(inArray(userContracts.userId, userIds), running, gte(userContracts.endsAt, at)))
    .orderBy(asc(userContracts.id))
    .for('no key update');
}

export async function setContractProgress(
  tx: Tx,
  id: string,
  progress: number,
  completedAt: Date | null
) {
  await tx.update(userContracts).set({ progress, completedAt }).where(eq(userContracts.id, id));
}

/** Every contract since `day`, and older ones that are not settled and ended after `endedAfter`. */
export function listContracts(db: QueryDb, userId: string, day: string, endedAfter: Date) {
  return db
    .select()
    .from(userContracts)
    .where(
      and(
        eq(userContracts.userId, userId),
        or(
          gte(userContracts.contractDay, day),
          and(
            isNull(userContracts.returnedAt),
            isNull(userContracts.collectedAt),
            gt(userContracts.endsAt, endedAfter)
          )
        )
      )
    )
    .orderBy(asc(userContracts.contractDay), asc(userContracts.position));
}

export async function findContract(db: QueryDb, userId: string, id: string) {
  const [row] = await db
    .select()
    .from(userContracts)
    .where(and(eq(userContracts.id, id), eq(userContracts.userId, userId)));
  return row;
}

export async function insertContracts(tx: Tx, rows: NewContract[]) {
  if (rows.length > 0) await tx.insert(userContracts).values(rows).onConflictDoNothing();
}

/** False if it was accepted before. */
export async function markContractAccepted(
  tx: Tx,
  id: string,
  { acceptedAt, endsAt, progress }: { acceptedAt: Date; endsAt: Date; progress: number }
): Promise<boolean> {
  const rows = await tx
    .update(userContracts)
    .set({ acceptedAt, endsAt, progress })
    .where(and(eq(userContracts.id, id), isNull(userContracts.acceptedAt)))
    .returning({ id: userContracts.id });
  return rows.length > 0;
}

/** False unless it was still running. */
export async function markContractReturned(db: QueryDb, id: string, returnedAt: Date) {
  const rows = await db
    .update(userContracts)
    .set({ returnedAt })
    .where(and(eq(userContracts.id, id), running))
    .returning({ id: userContracts.id });
  return rows.length > 0;
}

/** False unless it was fulfilled and not collected yet. */
export async function markContractCollected(tx: Tx, id: string, collectedAt: Date) {
  const rows = await tx
    .update(userContracts)
    .set({ collectedAt })
    .where(
      and(
        eq(userContracts.id, id),
        isNotNull(userContracts.completedAt),
        isNull(userContracts.collectedAt)
      )
    )
    .returning({ id: userContracts.id });
  return rows.length > 0;
}

export async function deleteContractsOfUser(tx: Tx, userId: string) {
  await tx.delete(userContracts).where(eq(userContracts.userId, userId));
}
