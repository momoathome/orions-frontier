import { entriesOf, isOneOf } from '@orions-frontier/shared';
import type { BotProfile } from '../../lib/db/schema/bot-controllers.js';
import type { GoalBotState, GoalResult, StationSnapshot } from './goal-state.js';
import { selectGoal } from './goal-driven-v1.js';
import type { CategoryWeights, GoalCandidate } from './goal-driven-v1.js';
import { goalTypes } from './repositories/bot-controllers.js';
import {
  generateRaidCandidates,
  generateRetaliateCandidates,
  stepRaid,
  stepRetaliate,
  raidSource,
  retaliationSource,
} from './goals/conflict.js';
import {
  generateEconomicCandidates,
  stepStabilizeStation,
  stepIncreaseIncome,
  stepIncreaseCapacity,
} from './goals/economy.js';
import {
  generateExploreSectorCandidate,
  generateEstablishColonyCandidate,
  stepExploreSector,
  stepEstablishColony,
  expansionOrigin,
} from './goals/expansion.js';
import {
  generateFortifyCandidate,
  generateBuildStrikeForceCandidate,
  stepFortifyStation,
  stepBuildStrikeForce,
} from './goals/military.js';
import { stepResearchTechnology } from './goals/research.js';
import { generateSalvageCandidates, stepSalvage, salvageSource } from './goals/salvage.js';
import { generateOnboardingCandidate, stepOnboardingMission } from './goals/onboarding.js';
import {
  discardedYieldShare,
  hasMinerSupply,
  isStarved,
  prioritizeStationsForStabilization,
  pickAvailableMinerKey,
  selectBestAsteroid,
  starvedResource,
} from './goals/shared.js';
import { balanceStations } from './goals/logistics.js';

// ---------------------------------------------------------------------------
// Maintenance
// ---------------------------------------------------------------------------

/** Above this share of discarded yield a busy miner is moved to an asteroid with room. */
const MISPLACED_MINER_SHARE = 0.5;

/**
 * Check for urgent maintenance: reassign an idle miner to a visible asteroid.
 * This is performed before the goal step and does not replace the active goal.
 */
export async function checkUrgentMaintenance(state: GoalBotState): Promise<GoalResult | null> {
  for (const station of prioritizeStationsForStabilization(state)) {
    const minerKey = pickAvailableMinerKey(station);
    if (!minerKey) continue;

    const asteroid = selectBestAsteroid(state, station, minerKey);
    if (!asteroid) continue;

    return {
      type: 'success',
      intent: {
        type: 'assign_miner',
        stationId: station.id,
        asteroidId: asteroid.id,
        spacecraftKey: minerKey,
        amount: 1,
      },
      reason: `Urgent: assigning free ${minerKey} miner at ${station.name} to asteroid ${asteroid.id}`,
    };
  }
  // A miner stuck on the wrong resource is recalled; once docked the pass above reassigns it.
  for (const station of prioritizeStationsForStabilization(state)) {
    if (station.miningAssignments.some((assignment) => assignment.recallRequestedAmount > 0)) {
      continue;
    }
    const starved = starvedResource(state, station);
    const target = (assignment: StationSnapshot['miningAssignments'][number]) => {
      const best = selectBestAsteroid(state, station, assignment.spacecraftKey);
      return state.visibleAsteroids.find((asteroid) => asteroid.id === best?.id);
    };
    // A miner already bringing home another starved resource stays, or one Mole ping-pongs.
    const suppliesStarved = (assignment: StationSnapshot['miningAssignments'][number]) =>
      starved !== null &&
      (target(assignment)?.remainingByResource[starved] ?? 0) > 0 &&
      !entriesOf(
        state.visibleAsteroids.find((a) => a.id === assignment.asteroidId)?.remainingByResource ??
          {}
      ).some(([resourceKey, amount]) => amount > 0 && isStarved(station, resourceKey));
    // Most of what it brings home would be discarded while another asteroid has room.
    const misplaced = (assignment: StationSnapshot['miningAssignments'][number]) => {
      const current = state.visibleAsteroids.find((a) => a.id === assignment.asteroidId);
      const next = target(assignment);
      return (
        current !== undefined &&
        next !== undefined &&
        next.id !== current.id &&
        discardedYieldShare(station, current) > MISPLACED_MINER_SHARE &&
        discardedYieldShare(station, next) <= MISPLACED_MINER_SHARE
      );
    };
    const assignment = station.miningAssignments
      .filter((candidate) => candidate.assignedAmount > 0)
      .sort((left, right) => left.id.localeCompare(right.id))
      .find((candidate) => suppliesStarved(candidate) || misplaced(candidate));
    if (!assignment) continue;
    return {
      type: 'success',
      intent: {
        type: 'recall_miner',
        stationId: station.id,
        assignmentId: assignment.id,
        asteroidId: assignment.asteroidId,
      },
      reason: suppliesStarved(assignment)
        ? `Urgent: recalling a ${assignment.spacecraftKey} at ${station.name} to mine ${starved}`
        : `Urgent: recalling a ${assignment.spacecraftKey} at ${station.name} from resources the storage cannot take`,
    };
  }
  return balanceStations(state);
}

/** The station a goal acts from; each goal family picks its own. */
function findStationForGoal(
  state: GoalBotState,
  targetRef: string,
  goalType: string,
  profile: BotProfile
): StationSnapshot | undefined {
  const [kind, id = ''] = targetRef.split(':');
  switch (kind) {
    case 'station': {
      const ownStation = state.ownStations.find((station) => station.id === id);
      if (ownStation || goalType !== 'raid') return ownStation;
      return raidSource(state, id, profile);
    }
    case 'tech':
      return state.ownStations.find((station) => station.id === id);
    case 'sector':
      return expansionOrigin(state, targetRef, goalType);
    case 'user':
      return retaliationSource(state, id, profile);
    case 'debris':
      return salvageSource(state, id);
    default:
      return undefined;
  }
}

// ---------------------------------------------------------------------------
// Candidate generation
// ---------------------------------------------------------------------------

export async function generateGoalCandidates(
  state: GoalBotState,
  profile?: BotProfile
): Promise<GoalCandidate[]> {
  const usedProfile: BotProfile = profile ?? 'industrialist';
  const economic = generateEconomicCandidates(state, usedProfile);
  const expansion: GoalCandidate[] = [];
  const conflict: GoalCandidate[] = [];

  // Each station is independent; avoid serial database round trips for expansion previews.
  const perStationCandidates = await Promise.all(
    state.ownStations.map(async (station) => {
      if (!hasMinerSupply(station)) return {};
      const [explore, colony] = await Promise.all([
        generateExploreSectorCandidate(state, station, usedProfile),
        generateEstablishColonyCandidate(state, station, usedProfile),
      ]);
      return {
        explore,
        colony,
        fortify: generateFortifyCandidate(state, station),
        strike: generateBuildStrikeForceCandidate(state, station, usedProfile),
      };
    })
  );
  for (const candidates of perStationCandidates) {
    if (candidates.explore) expansion.push(candidates.explore);
    if (candidates.colony) expansion.push(candidates.colony);
    if (candidates.fortify) conflict.push(candidates.fortify);
    if (candidates.strike) conflict.push(candidates.strike);
  }

  // Raid & retaliate candidates (conflict)
  const raidCandidates = generateRaidCandidates(state, usedProfile);
  conflict.push(...raidCandidates);
  const retaliateCandidates = generateRetaliateCandidates(state, usedProfile);
  conflict.push(...retaliateCandidates);

  // Salvage candidates
  const salvageCandidates = generateSalvageCandidates(state, usedProfile);
  economic.push(...salvageCandidates);

  const onboarding = generateOnboardingCandidate(state);
  if (onboarding) economic.push(onboarding);

  return [...economic, ...expansion, ...conflict];
}

// ---------------------------------------------------------------------------
// Step dispatch
// ---------------------------------------------------------------------------

export async function determineNextStep(
  state: GoalBotState,
  profile: BotProfile,
  goalType: string,
  targetRef: string
): Promise<GoalResult> {
  if (!isOneOf(goalTypes, goalType)) {
    return { type: 'blocked', reason: `No step implementation for ${goalType}` };
  }
  const station = findStationForGoal(state, targetRef, goalType, profile);
  if (!station) return { type: 'blocked', reason: `Station for ${targetRef} not found` };

  switch (goalType) {
    case 'stabilize_station':
      return stepStabilizeStation(state, station, profile);
    case 'increase_income':
      return stepIncreaseIncome(state, station, profile);
    case 'increase_capacity':
      return stepIncreaseCapacity(state, station, targetRef, profile);
    case 'research_technology':
      return stepResearchTechnology(state, station, targetRef, profile);
    case 'explore_sector':
      return stepExploreSector(state, station, targetRef, profile);
    case 'establish_colony':
      return stepEstablishColony(state, station, targetRef, profile);
    case 'fortify_station':
      return stepFortifyStation(state, station, targetRef, profile);
    case 'build_strike_force':
      return stepBuildStrikeForce(state, station, targetRef, profile);
    case 'raid':
      return stepRaid(state, station, targetRef, profile);
    case 'retaliate':
      return stepRetaliate(state, station, targetRef, profile);
    case 'salvage':
      return stepSalvage(state, station, targetRef, profile);
    case 'onboarding_mission':
      return stepOnboardingMission(state, station, targetRef, profile);
  }
}

// ---------------------------------------------------------------------------
// Goal selection wrapper
// ---------------------------------------------------------------------------

/** Candidates of one loaded state, generated once and shared by every station's selection. */
const stationCandidateCache = new WeakMap<GoalBotState, Promise<GoalCandidate[]>>();

/**
 * Selects a goal; with `stationId`, only among goals that station acts from, so each station of a
 * bot pursues a goal of its own.
 */
export async function selectGoalForState(
  state: GoalBotState,
  profile: BotProfile,
  activeGoal: { goalType: string; targetRef: string } | null,
  weights?: CategoryWeights,
  activeCommitment = 25,
  stationId?: string
): Promise<{
  selected: GoalCandidate | null;
  reason: string;
  activeCandidateFound: boolean;
}> {
  let generated =
    stationId === undefined
      ? generateGoalCandidates(state, profile)
      : stationCandidateCache.get(state);
  if (!generated) {
    generated = generateGoalCandidates(state, profile);
    stationCandidateCache.set(state, generated);
  }
  const candidates = (await generated)
    .filter(
      (candidate) =>
        stationId === undefined ||
        findStationForGoal(state, candidate.targetRef, candidate.goalType, profile)?.id ===
          stationId
    )
    .map((candidate) => ({ ...candidate }));
  const typedActive =
    activeGoal && isOneOf(goalTypes, activeGoal.goalType)
      ? { goalType: activeGoal.goalType, targetRef: activeGoal.targetRef }
      : null;
  if (typedActive) {
    const activeCandidate = candidates.find(
      (candidate) =>
        candidate.goalType === typedActive.goalType && candidate.targetRef === typedActive.targetRef
    );
    if (activeCandidate) {
      activeCandidate.commitment = Math.max(activeCandidate.commitment, activeCommitment);
    }
  }
  const result = selectGoal(candidates, profile, typedActive, weights);
  const activeCandidateFound =
    typedActive !== null &&
    candidates.some(
      (candidate) =>
        candidate.goalType === typedActive.goalType && candidate.targetRef === typedActive.targetRef
    );
  return {
    selected: result.selected,
    reason: result.reason,
    activeCandidateFound,
  };
}
