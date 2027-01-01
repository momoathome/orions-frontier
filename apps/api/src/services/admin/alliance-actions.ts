import type { AdminAlliance, AdminAllianceActionRequest } from '@orions-frontier/shared';
import { getDb, type Tx } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { publishUserEvent } from '../../lib/realtime.js';
import {
  addMemberAsOperator,
  describeAllianceAsOperator,
  disbandAllianceAsOperator,
  getAlliance,
  removeMemberAsOperator,
  renameAllianceAsOperator,
  setFounderAsOperator,
} from '../alliance/index.js';
import { insertAdminAction } from '../auth/index.js';
import { getActionLog } from './action-log.js';

export async function getAdminAlliance(allianceId: string): Promise<AdminAlliance> {
  const [profile, actions] = await Promise.all([
    getAlliance(allianceId),
    getActionLog({ allianceId }),
  ]);
  return { profile, actions };
}

function change(tx: Tx, allianceId: string, request: AdminAllianceActionRequest, now: Date) {
  switch (request.action) {
    case 'rename_alliance':
      return renameAllianceAsOperator(tx, allianceId, request, now);
    case 'set_description':
      return describeAllianceAsOperator(tx, allianceId, request.description, now);
    case 'add_member':
      return addMemberAsOperator(tx, allianceId, request.username, now);
    case 'remove_member':
      return removeMemberAsOperator(tx, allianceId, request.userId, now);
    case 'set_founder':
      return setFounderAsOperator(tx, allianceId, request.userId, now);
    case 'disband_alliance':
      return disbandAllianceAsOperator(tx, allianceId, now);
  }
}

/** Changes an alliance, logs it and tells the players concerned, all or nothing. */
export async function applyAllianceAction(
  adminId: string,
  allianceId: string,
  request: AdminAllianceActionRequest,
  now = gameNow()
): Promise<void> {
  const { affected } = await getDb().transaction(async (tx) => {
    const done = await change(tx, allianceId, request, now);
    await insertAdminAction(tx, {
      adminId,
      userId: done.userId,
      allianceId: done.ended ? null : allianceId,
      alliance: done.alliance,
      action: request.action,
      previousName: done.previousName,
      createdAt: now,
    });
    return done;
  });
  for (const userId of affected) publishUserEvent(userId, 'alliance_changed', {});
}
