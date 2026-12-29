import { AppError, ErrorCode, type AdminActionRequest } from '@orions-frontier/shared';
import { getDb, type Tx } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { closeUserSockets } from '../../lib/realtime.js';
import { insertAdminAction } from './repositories/admin-actions.js';
import { findUserForUpdate, renameUser, updateUser, type UserRow } from './repositories/users.js';

const refuse = (message: string) => new AppError(ErrorCode.INVALID_INPUT, message);

async function applyAction(tx: Tx, user: UserRow, request: AdminActionRequest) {
  const locked = user.status === 'banned';
  switch (request.action) {
    // The token version stays, so unlocking gives back every session and API token.
    case 'lock':
      if (locked) throw refuse('This account is already locked');
      return updateUser(tx, user.id, { status: 'banned' });
    case 'unlock':
      if (!locked) throw refuse('This account is not locked');
      return updateUser(tx, user.id, { status: 'active' });
    case 'password_link':
      if (locked) throw refuse('This account is locked, so the link would not work');
      return;
    case 'rename':
      if (user.username === request.name) throw refuse('The account already has this name');
      if (!(await renameUser(tx, user.id, request.name))) {
        throw new AppError(ErrorCode.ALREADY_EXISTS, 'Username already taken');
      }
  }
}

/**
 * Changes a player's account and logs it, both or neither. The world goes on for a locked player.
 * Returns the account as it was before.
 */
export async function applyAdminAction(
  adminId: string,
  userId: string,
  request: AdminActionRequest,
  now = gameNow()
): Promise<UserRow> {
  const user = await getDb().transaction(async (tx) => {
    const found = await findUserForUpdate(tx, userId);
    if (found?.role !== 'player' || found.status === 'inactive') {
      throw new AppError(ErrorCode.NOT_FOUND, 'No such player');
    }
    await applyAction(tx, found, request);
    await insertAdminAction(tx, {
      adminId,
      userId,
      action: request.action,
      reason: request.reason,
      previousName: request.action === 'rename' ? found.username : null,
      createdAt: now,
    });
    return found;
  });
  if (request.action === 'lock') closeUserSockets(userId);
  return user;
}
