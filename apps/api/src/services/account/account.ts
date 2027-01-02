import {
  AppError,
  DELETED_EMAIL_DOMAIN,
  DELETED_NAME_PREFIX,
  ErrorCode,
  required,
} from '@orions-frontier/shared';
import { getDb, type Tx } from '../../lib/db/index.js';
import {
  createRealtimeExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';
import { deleteAchievementsOfUser } from '../achievements/index.js';
import { removeDeletedPlayer } from '../alliance/index.js';
import {
  confirmPassword,
  deleteAdminActionsOfUser,
  deleteActivityOfUser,
  deleteApiTokensOfUser,
  deletePlayerNotesOfUser,
  findUserForUpdate,
  updateUser,
} from '../auth/index.js';
import { destroyStation } from '../combat/index.js';
import { deleteFeedbackOfUser } from '../feedback/index.js';
import { deleteLogbookOfUser } from '../logbook/index.js';
import { deleteMessagesOfUser } from '../messages/index.js';
import { deleteWorldMissionsOfUser, lockUserWorldMissions } from '../missions/index.js';
import { deleteSubscriptionsOfUser } from '../notifications/index.js';
import { deleteClaimsOfUser } from '../onboarding/index.js';
import { deleteResearchOfUser, lockUserResearch } from '../research/index.js';
import {
  deleteQueueOfUser,
  findStationForUpdate,
  listStationIdsByUser,
  updateStation,
} from '../station/index.js';

type User = NonNullable<Awaited<ReturnType<typeof findUserForUpdate>>>;

/**
 * Deletes everything personal and every station, at once and for good. The user row stays without a
 * name, because the combat reports of other players hang on it.
 *
 * known-limit: deleting denies an attacker under way the loot; add a waiting period once abused.
 */
export async function deleteAccount(
  userId: string,
  password: string,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<void> {
  const confirmed = await confirmPassword(userId, password);
  if (confirmed.role !== 'player') {
    throw new AppError(ErrorCode.FORBIDDEN, 'Only player accounts can be deleted here');
  }
  const mayDelete = (user: User | undefined) => {
    if (user?.status !== 'active' || user.tokenVersion !== confirmed.tokenVersion) {
      throw new AppError(ErrorCode.UNAUTHORIZED, 'Authentication required');
    }
  };
  await getDb().transaction((tx) => closeAccount(tx, userId, mayDelete, context));
}

/**
 * The deletion itself. `check` throws if the locked account must stay. Returns the account as it was.
 */
export async function closeAccount(
  tx: Tx,
  userId: string,
  check: (user: User | undefined) => void,
  context: GameExecutionContext
): Promise<User> {
  // Lock order as everywhere: missions and research, alliance, user, then stations by id.
  await lockUserWorldMissions(tx, userId);
  await lockUserResearch(tx, userId);
  await removeDeletedPlayer(tx, userId, context.now);
  const user = await findUserForUpdate(tx, userId);
  check(user);
  // Before the stations, so no settler lands and no ship finds a refuge on a new colony.
  await deleteWorldMissionsOfUser(tx, userId);
  for (const { id } of (await listStationIdsByUser(tx, userId)).sort((a, b) =>
    a.id.localeCompare(b.id)
  )) {
    const station = await findStationForUpdate(tx, id);
    if (station && !station.destroyedAt) await destroyStation(tx, station, context);
    await updateStation(tx, id, { name: 'Abandoned station' });
  }
  await deleteQueueOfUser(tx, userId);
  await deleteResearchOfUser(tx, userId);
  await deleteClaimsOfUser(tx, userId);
  await deleteMessagesOfUser(tx, userId);
  await deleteFeedbackOfUser(tx, userId);
  await deleteLogbookOfUser(tx, userId);
  await deleteSubscriptionsOfUser(tx, userId);
  await deleteApiTokensOfUser(tx, userId);
  await deleteAdminActionsOfUser(tx, userId);
  await deletePlayerNotesOfUser(tx, userId);
  await deleteAchievementsOfUser(tx, userId);
  await deleteActivityOfUser(tx, userId);
  await updateUser(tx, userId, {
    username: `${DELETED_NAME_PREFIX} ${userId.slice(0, 8)}`,
    email: `${userId}${DELETED_EMAIL_DOMAIN}`,
    // Not a bcrypt hash, so no password matches it.
    passwordHash: '',
    status: 'inactive',
    lastSeenAt: null,
    awaySince: null,
    awayUntil: null,
    // Stays the time of the deletion, so closed accounts can be counted per day.
    updatedAt: context.now,
  });
  return required(user, 'closed account');
}
