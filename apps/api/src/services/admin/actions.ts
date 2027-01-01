import type { AdminActionRequest } from '@orions-frontier/shared';
import { applyAdminAction } from '../auth/index.js';
import { forgetPlayers } from './players.js';

/** Acts on the player's account; returns it as it was. */
export async function actOnPlayer(adminId: string, playerId: string, request: AdminActionRequest) {
  const player = await applyAdminAction(adminId, playerId, request);
  forgetPlayers();
  return player;
}
