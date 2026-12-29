import type { AdminActionRequest } from '@orions-frontier/shared';
import { applyAdminAction, confirmPassword } from '../auth/index.js';
import { forgetPlayers } from './players.js';

/** Checks the admin's own password, then acts on the player's account; returns it as it was. */
export async function actOnPlayer(adminId: string, playerId: string, request: AdminActionRequest) {
  await confirmPassword(adminId, request.password);
  const player = await applyAdminAction(adminId, playerId, request);
  forgetPlayers();
  return player;
}
