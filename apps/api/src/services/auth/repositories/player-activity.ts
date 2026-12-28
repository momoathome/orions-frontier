import { eq, lt, sql } from 'drizzle-orm';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { activityTotals, playerActivity } from '../../../lib/db/schema/player-activity.js';

/** False when the day was already recorded. */
export async function insertActiveDay(tx: Tx, userId: string, day: string): Promise<boolean> {
  const rows = await tx
    .insert(playerActivity)
    .values({ userId, day })
    .onConflictDoNothing()
    .returning({ day: playerActivity.day });
  return rows.length > 0;
}

export async function countActivePlayer(tx: Tx, signupDay: string, day: string) {
  await tx
    .insert(activityTotals)
    .values({ signupDay, day, players: 1 })
    .onConflictDoUpdate({
      target: [activityTotals.signupDay, activityTotals.day],
      set: { players: sql`${activityTotals.players} + 1` },
    });
}

export async function deleteActiveDaysBefore(db: QueryDb, day: string) {
  await db.delete(playerActivity).where(lt(playerActivity.day, day));
}

export async function deleteActivityOfUser(tx: Tx, userId: string) {
  await tx.delete(playerActivity).where(eq(playerActivity.userId, userId));
}
