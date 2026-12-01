import { AppError, ErrorCode } from '@orions-frontier/shared';
import type { GameExecutionContext } from '../../lib/game-execution-context.js';
import { claimOnboardingMission, getOnboarding } from '../../services/onboarding/index.js';
import type { PlaytestPopulationMember } from './population.js';

export interface OnboardingChapterClaim {
  userId: string;
  chapter: number;
}

/**
 * Claims each synthetic player's current beginner mission once it is done, through the same
 * service as the HTTP route. Bots stay out: the service refuses them. Returns finished chapters.
 */
export async function claimDueOnboarding(
  members: readonly PlaytestPopulationMember[],
  finished: Set<string>,
  context: GameExecutionContext
): Promise<OnboardingChapterClaim[]> {
  const chapters: OnboardingChapterClaim[] = [];
  for (const member of members) {
    if (member.populationKind !== 'synthetic_player' || finished.has(member.userId)) continue;
    const state = await getOnboarding(member.userId, context);
    const mission = state?.missions.find((m) => m.key === state.current);
    if (!mission) {
      finished.add(member.userId);
      continue;
    }
    if (!mission.done) continue;
    try {
      const after = await claimOnboardingMission(member.userId, mission.key, context);
      const next = after?.missions.find((m) => m.key === after.current);
      if (next?.chapter !== mission.chapter) {
        chapters.push({ userId: member.userId, chapter: mission.chapter });
      }
    } catch (error) {
      // A full warehouse or hangar is retried on a later step, as a player would.
      if (!(error instanceof AppError && error.code === ErrorCode.VALIDATION_ERROR)) throw error;
    }
  }
  return chapters;
}
