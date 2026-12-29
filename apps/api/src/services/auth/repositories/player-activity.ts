import { and, asc, between, countDistinct, eq, gte, inArray, lt, min, sql, sum } from 'drizzle-orm';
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

/** Days the user was active since `since`, oldest first. */
export async function listActiveDays(db: QueryDb, userId: string, since: string) {
  const rows = await db
    .select({ day: playerActivity.day })
    .from(playerActivity)
    .where(and(eq(playerActivity.userId, userId), gte(playerActivity.day, since)))
    .orderBy(asc(playerActivity.day));
  return rows.map((row) => row.day);
}

/** Days on which any of these users was active, both ends included. */
export function listActiveDaysOfUsers(db: QueryDb, userIds: string[], from: string, to: string) {
  return db
    .select({ userId: playerActivity.userId, day: playerActivity.day })
    .from(playerActivity)
    .where(and(inArray(playerActivity.userId, userIds), between(playerActivity.day, from, to)));
}

/** Different players active on any of these days. */
export async function countActivePlayers(db: QueryDb, from: string, to: string) {
  const [row] = await db
    .select({ players: countDistinct(playerActivity.userId) })
    .from(playerActivity)
    .where(between(playerActivity.day, from, to));
  return row?.players ?? 0;
}

/** The first day active players were counted; null before that. */
export async function findFirstCountedDay(db: QueryDb) {
  const [row] = await db.select({ day: min(activityTotals.day) }).from(activityTotals);
  return row?.day ?? null;
}

/** Active players per day, closed accounts included; days without any are missing. */
export function sumActivePlayersPerDay(db: QueryDb, from: string, to: string) {
  return db
    .select({ day: activityTotals.day, players: sum(activityTotals.players).mapWith(Number) })
    .from(activityTotals)
    .where(between(activityTotals.day, from, to))
    .groupBy(activityTotals.day);
}

/** Active players per signup day, from `signupsFrom` on. */
export function listReturningPlayers(db: QueryDb, signupsFrom: string) {
  return db.select().from(activityTotals).where(gte(activityTotals.signupDay, signupsFrom));
}
