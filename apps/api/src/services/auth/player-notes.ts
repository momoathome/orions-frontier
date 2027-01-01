import { AppError, ErrorCode, type AdminPlayerNote } from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import {
  deletePlayerNote,
  deletePlayerNotesUntil,
  insertPlayerNote,
  listPlayerNotes,
} from './repositories/player-notes.js';
import { findUserForUpdate } from './repositories/users.js';

/** The privacy page promises this limit: long enough to see that something happened again. */
const KEPT_MS = 365 * 24 * 60 * 60 * 1_000;

export async function getPlayerNotes(userId: string): Promise<AdminPlayerNote[]> {
  const rows = await listPlayerNotes(getDb(), userId);
  return rows.map(({ id, body, createdAt }) => ({
    id,
    body,
    createdAt: createdAt.toISOString(),
    endsAt: new Date(createdAt.getTime() + KEPT_MS).toISOString(),
  }));
}

/** The lock makes a deletion of the account wait or come first, so no note outlives its account. */
export async function addPlayerNote(userId: string, body: string, now = gameNow()): Promise<void> {
  await getDb().transaction(async (tx) => {
    const user = await findUserForUpdate(tx, userId);
    if (user?.role !== 'player' || user.status === 'inactive') {
      throw new AppError(ErrorCode.NOT_FOUND, 'No such player');
    }
    await insertPlayerNote(tx, { userId, body, createdAt: now });
  });
}

export async function removePlayerNote(userId: string, id: string): Promise<void> {
  if (!(await deletePlayerNote(getDb(), userId, id))) {
    throw new AppError(ErrorCode.NOT_FOUND, 'No such note');
  }
}

export const prunePlayerNotes = (now = gameNow()): Promise<void> =>
  deletePlayerNotesUntil(getDb(), new Date(now.getTime() - KEPT_MS));
