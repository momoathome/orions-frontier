import { and, desc, eq, lte } from 'drizzle-orm';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { playerNotes } from '../../../lib/db/schema/player-notes.js';

/** Newest first. */
export const listPlayerNotes = (db: QueryDb, userId: string) =>
  db
    .select()
    .from(playerNotes)
    .where(eq(playerNotes.userId, userId))
    .orderBy(desc(playerNotes.createdAt), desc(playerNotes.id));

export async function insertPlayerNote(tx: Tx, values: typeof playerNotes.$inferInsert) {
  await tx.insert(playerNotes).values(values);
}

/** False if this player has no such note. */
export async function deletePlayerNote(db: QueryDb, userId: string, id: string) {
  const rows = await db
    .delete(playerNotes)
    .where(and(eq(playerNotes.id, id), eq(playerNotes.userId, userId)))
    .returning({ id: playerNotes.id });
  return rows.length > 0;
}

export async function deletePlayerNotesUntil(db: QueryDb, until: Date) {
  await db.delete(playerNotes).where(lte(playerNotes.createdAt, until));
}

export async function deletePlayerNotesOfUser(tx: Tx, userId: string) {
  await tx.delete(playerNotes).where(eq(playerNotes.userId, userId));
}
