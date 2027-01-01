import {
  AppError,
  ErrorCode,
  type OnboardingMissionKey,
  type OnboardingState,
  type ResourceMap,
} from '@orions-frontier/shared';
import {
  attackProtectionEndsAt,
  isAttackProtected,
  ONBOARDING_MISSIONS,
} from '@orions-frontier/game-config';
import {
  completionEventId,
  type OnboardingChapterCompletedEvent,
} from '../../lib/completion-events.js';
import { getDb } from '../../lib/db/index.js';
import {
  createRealtimeExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';
import { publishUserEvent } from '../../lib/realtime.js';
import { announceUnlocks, recordProgress } from '../achievements/index.js';
import { findUserById, updateUser } from '../auth/index.js';
import { recordLogbookEvents } from '../logbook/index.js';
import {
  addRewardSpacecraft,
  creditStationResources,
  listActiveStationsByUser,
  listStationResources,
} from '../station/index.js';
import { ONBOARDING_CONDITIONS } from './conditions.js';
import { insertClaim, listClaimedMissions } from './repositories/user-onboarding.js';
import { loadOnboardingSnapshot } from './snapshot.js';

/** Null for players who hid the missions. Bots get them too, under the same rules. */
export async function getOnboarding(
  userId: string,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<OnboardingState | null> {
  const user = await findUserById(userId);
  if (!user || user.onboardingHiddenAt) return null;

  const db = getDb();
  const claimed = await listClaimedMissions(db, userId);
  // Once everything is claimed the game state no longer matters; skip reading it.
  const finished = ONBOARDING_MISSIONS.every((mission) => claimed.has(mission.key));
  const snapshot = finished ? null : await loadOnboardingSnapshot(db, user);
  const missions = ONBOARDING_MISSIONS.map((mission) => ({
    key: mission.key,
    chapter: mission.chapter,
    optional: mission.optional ?? false,
    reward: mission.reward,
    claimed: claimed.has(mission.key),
    ...(snapshot ? ONBOARDING_CONDITIONS[mission.key](snapshot) : { done: true, progress: null }),
  }));

  return {
    missions,
    current: missions.find((mission) => !mission.claimed)?.key ?? null,
    protectedUntil: isAttackProtected(user, context.now)
      ? attackProtectionEndsAt(user.createdAt, user.protectedUntil).toISOString()
      : null,
  };
}

/** Whether every mission of the chapter is claimed or skipped. */
export async function hasFinishedChapter(userId: string, chapter: number): Promise<boolean> {
  const claimed = await listClaimedMissions(getDb(), userId);
  return ONBOARDING_MISSIONS.every(
    (mission) => mission.chapter !== chapter || claimed.has(mission.key)
  );
}

const rejected = (message: string, reason: string) =>
  new AppError(ErrorCode.VALIDATION_ERROR, message, { reason });

/**
 * Books the reward of the current mission once. The primary key serialises concurrent claims:
 * the second insert waits for the first and then finds the row, so nothing is paid twice.
 */
export async function claimOnboardingMission(
  userId: string,
  missionKey: OnboardingMissionKey,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<OnboardingState | null> {
  const user = await findUserById(userId);
  if (!user) throw new AppError(ErrorCode.NOT_FOUND, 'User not found');

  const { stationId, events } = await getDb().transaction(async (tx) => {
    const claimed = await listClaimedMissions(tx, userId);
    const index = ONBOARDING_MISSIONS.findIndex((mission) => !claimed.has(mission.key));
    const mission = ONBOARDING_MISSIONS[index];
    if (mission?.key !== missionKey) throw rejected('Not the current mission', 'not_current');
    const done = ONBOARDING_CONDITIONS[missionKey](await loadOnboardingSnapshot(tx, user)).done;
    // An optional mission claimed undone is skipped: the chain moves on without the reward.
    if (!done && !mission.optional) throw rejected('Mission not completed yet', 'not_done');
    const [home] = (await listActiveStationsByUser(tx, userId)).sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime()
    );
    if (!home) throw rejected('No active station', 'no_station');
    if (!(await insertClaim(tx, userId, missionKey, context.now, !done))) {
      throw rejected('Mission already claimed', 'already_claimed');
    }

    if (done) {
      const requested: ResourceMap = Object.fromEntries(
        mission.reward.resources.map((cost) => [cost.resourceKey, cost.amount])
      );
      const credited = await creditStationResources(tx, home.id, requested);
      // A full warehouse rolls the claim back instead of paying a capped reward.
      if (mission.reward.resources.some((cost) => credited[cost.resourceKey] !== cost.amount)) {
        throw rejected('Not enough storage for the reward', 'storage_full');
      }
      const craft = mission.reward.spacecraft;
      if (craft) await addRewardSpacecraft(tx, home.id, craft.key, craft.amount, context);
    }

    const { chapter } = mission;
    if (ONBOARDING_MISSIONS[index + 1]?.chapter === chapter) {
      return { stationId: home.id, events: [] };
    }
    const event: OnboardingChapterCompletedEvent = {
      type: 'onboarding_chapter_completed',
      eventId: completionEventId('onboarding_chapter_completed', userId, `chapter-${chapter}`),
      occurredAt: context.now,
      userId,
      stationId: home.id,
      chapter,
    };
    return {
      stationId: home.id,
      events: [event, ...(await recordProgress(tx, context.now, [event]))],
    };
  });

  const rows = await listStationResources(getDb(), stationId);
  publishUserEvent(userId, 'resources_updated', {
    stationId,
    resources: Object.fromEntries(rows.map((row) => [row.resourceKey, row.amount])),
  });
  await recordLogbookEvents(events);
  announceUnlocks(events);
  return getOnboarding(userId, context);
}

export async function hideOnboarding(
  userId: string,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<void> {
  await updateUser(getDb(), userId, { onboardingHiddenAt: context.now });
}

/** Brings the missions back from the settings; claimed missions stay claimed. */
export async function showOnboarding(userId: string): Promise<void> {
  await updateUser(getDb(), userId, { onboardingHiddenAt: null });
}
