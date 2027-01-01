import { ErrorCode } from '@orions-frontier/shared';
import type { Tx } from '../../lib/db/index.js';
import { findUserByUsername, updateUser } from '../auth/index.js';
import { recordAllianceEntries } from '../logbook/index.js';
import {
  admitMember,
  entry,
  entryData,
  fail,
  label,
  lockAlliance,
  lockFreePlayer,
  takeOutMember,
  validateProfile,
} from './alliance.js';
import {
  findAlliance,
  findMembership,
  listMembers,
  updateAlliance,
} from './repositories/alliances.js';

// What the operator does to an alliance, in the caller's transaction, which also logs it.

interface OperatorChange {
  /** The player concerned; null when it is the whole alliance. */
  userId: string | null;
  /** Tag and name right after the change. */
  alliance: string;
  previousName: string | null;
  ended: boolean;
  /** Whose view of the alliance is out of date. */
  affected: string[];
}

const memberIds = async (tx: Tx, allianceId: string) =>
  (await listMembers(tx, allianceId)).map((member) => member.userId);

export async function renameAllianceAsOperator(
  tx: Tx,
  allianceId: string,
  input: { tag: string; name: string },
  now: Date
): Promise<OperatorChange> {
  const { tag, name } = validateProfile({ tag: input.tag, name: input.name });
  const alliance = await lockAlliance(tx, allianceId);
  if (alliance.tag === tag && alliance.name === name) {
    fail(ErrorCode.INVALID_INPUT, 'The alliance already has this tag and name');
  }
  const renamed =
    (await updateAlliance(tx, allianceId, { tag, name })) ??
    fail(ErrorCode.ALREADY_EXISTS, 'Alliance tag or name already taken');
  const affected = await memberIds(tx, allianceId);
  await recordAllianceEntries(
    tx,
    affected.map((userId) =>
      entry(
        userId,
        `${allianceId}:renamed`,
        `The operator renamed your alliance ${label(alliance)} to ${label(renamed)}`,
        entryData('renamed', renamed),
        now
      )
    )
  );
  return {
    userId: null,
    alliance: label(renamed),
    previousName: label(alliance),
    ended: false,
    affected,
  };
}

/** Neither the waiting time after leaving nor the member limit binds the operator. */
export async function addMemberAsOperator(
  tx: Tx,
  allianceId: string,
  username: string,
  now: Date
): Promise<OperatorChange> {
  const alliance = await lockAlliance(tx, allianceId);
  const found = await findUserByUsername(tx, username);
  if (!found || found.status === 'inactive') {
    return fail(ErrorCode.NOT_FOUND, 'There is no player with this name');
  }
  const membership = await findMembership(tx, found.id);
  const current = membership && (await findAlliance(tx, membership.allianceId));
  if (current) {
    fail(
      ErrorCode.INVALID_INPUT,
      current.id === allianceId
        ? 'The player is in this alliance already'
        : `The player is in ${label(current)}; remove them there first`
    );
  }
  await lockFreePlayer(tx, found.id, now, true);
  await admitMember(tx, alliance, found.id, `The operator added you to ${label(alliance)}`, now);
  return {
    userId: found.id,
    alliance: label(alliance),
    previousName: null,
    ended: false,
    affected: await memberIds(tx, allianceId),
  };
}

/** Like a removal by the founder, who can be removed as well. */
export async function removeMemberAsOperator(
  tx: Tx,
  allianceId: string,
  userId: string,
  now: Date
): Promise<OperatorChange> {
  const alliance = await lockAlliance(tx, allianceId);
  if ((await findMembership(tx, userId))?.allianceId !== allianceId) {
    fail(ErrorCode.NOT_FOUND, 'The player is not in this alliance any more');
  }
  const rest = await takeOutMember(tx, alliance, userId, now);
  await updateUser(tx, userId, { allianceLeftAt: now });
  await recordAllianceEntries(tx, [
    entry(
      userId,
      `${allianceId}:kicked`,
      `The operator removed you from ${label(alliance)}`,
      entryData('kicked', alliance),
      now
    ),
  ]);
  return {
    userId,
    alliance: label(alliance),
    previousName: null,
    ended: rest.length === 0,
    affected: [userId, ...rest.map((member) => member.userId)],
  };
}
