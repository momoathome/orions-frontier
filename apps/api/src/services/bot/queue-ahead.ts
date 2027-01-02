import { isResearchKey } from '@orions-frontier/game-config';
import type { ResearchLevels } from '@orions-frontier/shared';
import type { BotProfile } from '../../lib/db/schema/bot-controllers.js';
import { determineNextStep, intentCosts, leavesSavings } from './goal-lifecycle.js';
import { scoreCandidate, type CategoryWeights, type GoalCandidate } from './goal-driven-v1.js';
import type { GoalBotState, GoalResult, ResourceCost, StationSnapshot } from './goal-state.js';
import type { BotIntent } from './intent.js';
import { generateEconomicCandidates, generateIncreaseIncomeCandidate } from './goals/economy.js';
import { generateBuildStrikeForceCandidate, generateFortifyCandidate } from './goals/military.js';
import { generateResearchCandidates } from './goals/research.js';
import { hasMinerSupply } from './goals/shared.js';

/** A waiting building, defense or research job, as the station and research queues hold it. */
export interface WaitingJob {
  stationId: string | null;
  kind: string;
  key: string;
  targetLevel: number;
}

/** Jobs a bot lines up per queue; more would tie up its stock in plans it may outgrow. */
const MAX_JOBS_AHEAD = 3;

/** One queue: the state once its jobs are done, the candidates for it and what may enter it. */
interface QueuePlan {
  state: GoalBotState;
  intents: readonly BotIntent['type'][];
  candidates: (state: GoalBotState, station: StationSnapshot) => (GoalCandidate | null)[];
}

/** Ordered ships take their crew but do nothing yet. */
const withOrderedShips = (state: GoalBotState): GoalBotState => ({
  ...state,
  ownStations: state.ownStations.map((station) => ({
    ...station,
    fleets: [
      ...station.fleets,
      ...station.builds.map((build) => ({ ...build, lockedAmount: build.amount })),
    ],
    builds: [],
  })),
});

function withResearch(state: GoalBotState, waiting: readonly WaitingJob[]): GoalBotState {
  const levels: ResearchLevels = { ...state.research.levels };
  for (const key of state.research.active) levels[key] = (levels[key] ?? 0) + 1;
  for (const { key, targetLevel } of waiting) if (isResearchKey(key)) levels[key] = targetLevel;
  return {
    ...state,
    research: { ...state.research, levels, active: [] },
    ownStations: state.ownStations.map((station) => ({ ...station, research: levels })),
  };
}

function withUpgrades(
  state: GoalBotState,
  stationId: string,
  waiting: readonly WaitingJob[]
): GoalBotState {
  const levelOf = (key: string, row: { level: number; upgradeEndsAt: Date | null }) =>
    Math.max(
      row.level + (row.upgradeEndsAt ? 1 : 0),
      ...waiting.filter((job) => job.key === key).map((job) => job.targetLevel)
    );
  return {
    ...state,
    ownStations: state.ownStations.map((station) =>
      station.id === stationId
        ? {
            ...station,
            buildings: station.buildings.map((row) => ({
              ...row,
              level: levelOf(row.buildingKey, row),
              upgradeEndsAt: null,
            })),
            defense: station.defense.map((row) => ({
              ...row,
              level: levelOf(row.upgradeKey, row),
              upgradeEndsAt: null,
            })),
          }
        : station
    ),
  };
}

/**
 * What to line up for the time the bot is away, as a player fills the queues before the night:
 * ships, then research, then buildings. Each queue is planned on what runs or waits in it, as the
 * services check it, and leaves alone what the goal has `reserved`.
 */
export async function queueAhead(
  state: GoalBotState,
  stationId: string,
  profile: BotProfile,
  jobs: readonly WaitingJob[],
  reserved: readonly ResourceCost[],
  weights?: CategoryWeights
): Promise<Extract<GoalResult, { type: 'success' }> | null> {
  const station = state.ownStations.find(({ id }) => id === stationId);
  if (!station || !hasMinerSupply(station)) return null;
  const research = jobs.filter((job) => job.kind === 'research');
  const upgrades = jobs.filter((job) => job.kind !== 'research' && job.stationId === stationId);

  const plans: QueuePlan[] = [];
  if (station.builds.length < MAX_JOBS_AHEAD) {
    plans.push({
      state: withOrderedShips(state),
      intents: ['build_spacecraft'],
      candidates: (planned, own) => [
        generateIncreaseIncomeCandidate(planned, own, profile),
        generateBuildStrikeForceCandidate(planned, own, profile),
      ],
    });
  }
  if (research.length < MAX_JOBS_AHEAD) {
    plans.push({
      state: withResearch(state, research),
      intents: ['start_research'],
      candidates: (planned, own) => generateResearchCandidates(planned, own, profile),
    });
  }
  if (upgrades.length < MAX_JOBS_AHEAD) {
    plans.push({
      state: withUpgrades(state, stationId, upgrades),
      intents: ['upgrade_building', 'upgrade_defense'],
      candidates: (planned, own) => [
        ...generateEconomicCandidates(planned, profile).filter(({ targetRef }) =>
          targetRef.split(':').includes(own.id)
        ),
        generateFortifyCandidate(planned, own, profile),
        generateBuildStrikeForceCandidate(planned, own, profile),
      ],
    });
  }

  for (const plan of plans) {
    const own = plan.state.ownStations.find(({ id }) => id === stationId) ?? station;
    const ranked = plan
      .candidates(plan.state, own)
      .flatMap((candidate) => (candidate ? [scoreCandidate(candidate, profile, weights)] : []))
      .filter((candidate) => candidate.score > 0)
      .sort((a, b) => b.score - a.score || a.targetRef.localeCompare(b.targetRef));
    for (const { goalType, targetRef } of ranked) {
      const step = await determineNextStep(plan.state, profile, goalType, targetRef);
      if (
        step.type === 'success' &&
        step.intent.stationId === stationId &&
        plan.intents.includes(step.intent.type) &&
        leavesSavings(own, intentCosts(plan.state, step.intent), reserved)
      ) {
        return { ...step, reason: `Queued ahead: ${step.reason}` };
      }
    }
  }
  return null;
}
