import {
  calculateDefenseUpgradeCost,
  calculateResearchCost,
  isResearchKey,
  requireSpacecraft,
} from '@orions-frontier/game-config';
import { entriesOf, isOneOf } from '@orions-frontier/shared';
import type { BotProfile } from '../../lib/db/schema/bot-controllers.js';
import type { GoalBotState, GoalResult, ResourceCost, StationSnapshot } from './goal-state.js';
import type { BotIntent } from './intent.js';
import { scoreCandidate, selectGoal } from './goal-driven-v1.js';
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
  droneCost,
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
  stepDefendStation,
} from './goals/military.js';
import { stepResearchTechnology } from './goals/research.js';
import { generateSalvageCandidates, stepSalvage, salvageSource } from './goals/salvage.js';
import { generateOnboardingCandidate, stepOnboardingMission } from './goals/onboarding.js';
import { bestMinerInvestment } from './goals/investment.js';
import {
  asCosts,
  buildingUpgradeCost,
  discardedYieldShare,
  hasFreeBuildSlot,
  hasMinerSupply,
  hoursUntilAffordable,
  isStarved,
  prioritizeStationsForStabilization,
  pickAvailableMinerKey,
  minerCount,
  selectBestAsteroid,
  sendMiners,
  starvedResource,
  unwarpedGroup,
} from './goals/shared.js';
import { balanceStations } from './goals/logistics.js';
import { stepHelpAlly } from './goals/support.js';

// ---------------------------------------------------------------------------
// Maintenance
// ---------------------------------------------------------------------------

/** Above this share of discarded yield a busy miner is moved to an asteroid with room. */
const MISPLACED_MINER_SHARE = 0.5;
/** Share of a station's miners that moves to a starved resource at once. */
const STARVED_MINER_SHARE = 0.2;

/**
 * Check for urgent maintenance: prepare for an incoming attack, help an ally, or reassign an idle miner to a visible asteroid.
 * This is performed before the goal step and does not replace the active goal.
 */
export async function checkUrgentMaintenance(
  state: GoalBotState,
  profile: BotProfile = 'industrialist'
): Promise<GoalResult | null> {
  for (const station of state.ownStations) {
    const defense = stepDefendStation(state, station);
    if (defense) return defense;
  }
  const help = stepHelpAlly(state, profile);
  if (help) return help;
  for (const station of prioritizeStationsForStabilization(state)) {
    const minerKey = pickAvailableMinerKey(station);
    if (!minerKey) continue;

    const assignment = sendMiners(state, station, minerKey, 'no miner stays idle');
    if (assignment) return assignment;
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
      !entriesOf(
        state.visibleAsteroids.find((a) => a.id === assignment.asteroidId)?.remainingByResource ??
          {}
      ).some(([resourceKey, amount]) => amount > 0 && isStarved(station, resourceKey)) &&
      (target(assignment)?.remainingByResource[starved] ?? 0) > 0;
    // Most of what it brings home would be discarded while another asteroid has room.
    const misplaced = (assignment: StationSnapshot['miningAssignments'][number]) => {
      const current = state.visibleAsteroids.find((a) => a.id === assignment.asteroidId);
      if (!current || discardedYieldShare(station, current) <= MISPLACED_MINER_SHARE) return false;
      const next = target(assignment);
      return (
        next !== undefined &&
        next.id !== current.id &&
        discardedYieldShare(station, next) <= MISPLACED_MINER_SHARE
      );
    };
    const assignment = station.miningAssignments
      .filter((candidate) => candidate.assignedAmount > 0)
      .sort((left, right) => left.id.localeCompare(right.id))
      .find((candidate) => suppliesStarved(candidate) || misplaced(candidate));
    if (!assignment) continue;
    const forStarved = suppliesStarved(assignment);
    // A share of the miners moves to the scarce resource; a group that fills a full storage moves whole.
    const amount = forStarved
      ? Math.min(
          assignment.assignedAmount,
          Math.max(1, Math.round(minerCount(station) * STARVED_MINER_SHARE))
        )
      : assignment.assignedAmount;
    return {
      type: 'success',
      intent: {
        type: 'recall_miner',
        stationId: station.id,
        assignmentId: assignment.id,
        asteroidId: assignment.asteroidId,
        amount,
      },
      reason: forStarved
        ? `Urgent: recalling ${amount}x ${assignment.spacecraftKey} at ${station.name} to mine ${starved}`
        : `Urgent: recalling ${amount}x ${assignment.spacecraftKey} at ${station.name} from resources the storage cannot take`,
    };
  }
  for (const station of state.ownStations) {
    if (station.miningAssignments.some((assignment) => assignment.recallRequestedAmount > 0)) {
      continue;
    }
    const group = unwarpedGroup(state, station);
    if (!group) continue;
    return {
      type: 'success',
      intent: {
        type: 'recall_miner',
        stationId: station.id,
        assignmentId: group.id,
        asteroidId: group.asteroidId,
        amount: group.assignedAmount,
      },
      reason: `Recalling ${group.assignedAmount}x ${group.spacecraftKey} at ${station.name} to fly at warp`,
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
        fortify: generateFortifyCandidate(state, station, usedProfile),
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

  const onboarding = await generateOnboardingCandidate(state, usedProfile);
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

/** A side step looks at this many of the next best goals. */
const MAX_SIDE_GOALS = 6;

/** What an intent takes from its station's stock, the Hydrogenium for its warp included. */
export function intentCosts(state: GoalBotState, intent: BotIntent): readonly ResourceCost[] {
  const costs = ordinaryCosts(state, intent);
  const fuel = 'warpFuel' in intent ? intent.warpFuel : undefined;
  return fuel ? [...costs, { resourceKey: 'hydrogenium', amount: fuel }] : costs;
}

function ordinaryCosts(state: GoalBotState, intent: BotIntent): readonly ResourceCost[] {
  const station = state.ownStations.find((own) => own.id === intent.stationId);
  if (!station) return [];
  switch (intent.type) {
    case 'build_spacecraft':
      return requireSpacecraft(intent.spacecraftKey).costs.map((cost) => ({
        ...cost,
        amount: cost.amount * intent.amount,
      }));
    case 'upgrade_building':
      return buildingUpgradeCost(station, intent.buildingKey);
    case 'upgrade_defense':
      return calculateDefenseUpgradeCost(
        intent.upgradeKey,
        (station.defense.find((d) => d.upgradeKey === intent.upgradeKey)?.level ?? 0) + 1
      );
    case 'start_research':
      return isResearchKey(intent.technologyKey)
        ? calculateResearchCost(
            intent.technologyKey,
            (state.research.levels[intent.technologyKey] ?? 0) + 1
          )
        : [];
    case 'start_expedition':
      return droneCost(state);
    case 'start_colonization':
    case 'start_transport':
      return asCosts(intent.cargo);
    default:
      return [];
  }
}

/** Whether the station can pay `spent` without touching what it has saved up of `reserved`. */
export function leavesSavings(
  station: StationSnapshot,
  spent: readonly ResourceCost[],
  reserved: readonly ResourceCost[]
): boolean {
  return spent.every(({ resourceKey }) => {
    const amount = spent
      .filter((cost) => cost.resourceKey === resourceKey)
      .reduce((sum, cost) => sum + cost.amount, 0);
    const saved = reserved.find((cost) => cost.resourceKey === resourceKey)?.amount ?? 0;
    return saved === 0 || (station.resources[resourceKey] ?? 0) - amount >= saved;
  });
}

/**
 * Something useful to do while the active goal saves, waits or is blocked: the next step of another goal
 * that leaves the savings alone, or miners that have paid for themselves before the goal is
 * affordable. The active goal stays.
 */
export async function findSideStep(
  state: GoalBotState,
  profile: BotProfile,
  goal: { goalType: string; targetRef: string },
  step: GoalResult,
  weights?: CategoryWeights,
  stationId?: string
): Promise<Extract<GoalResult, { type: 'success' }> | null> {
  if (step.type === 'success' || step.type === 'complete') return null;
  const station = findStationForGoal(state, goal.targetRef, goal.goalType, profile);
  const reserved = step.type === 'saving' ? step.costs : [];
  const others = (await stationCandidates(state, profile, stationId))
    .filter(
      (candidate) => candidate.goalType !== goal.goalType || candidate.targetRef !== goal.targetRef
    )
    .map((candidate) => scoreCandidate(candidate, profile, weights))
    .filter((candidate) => candidate.score > 0)
    .sort((a, b) => b.score - a.score || a.targetRef.localeCompare(b.targetRef))
    .slice(0, MAX_SIDE_GOALS);
  for (const other of others) {
    const side = await determineNextStep(state, profile, other.goalType, other.targetRef);
    if (side.type !== 'success') continue;
    const builder = state.ownStations.find((own) => own.id === side.intent.stationId);
    const needsSlot =
      side.intent.type === 'upgrade_building' || side.intent.type === 'upgrade_defense';
    if (needsSlot && builder && !hasFreeBuildSlot(builder)) continue;
    const local = station?.id === side.intent.stationId ? station : undefined;
    const paysBackInTime =
      local !== undefined &&
      side.intent.type === 'build_spacecraft' &&
      other.goalType === 'increase_income' &&
      (bestMinerInvestment(state, local, profile)?.paybackHours ?? Infinity) <
        hoursUntilAffordable(state, local, reserved);
    const touchesSavings =
      local !== undefined && !leavesSavings(local, intentCosts(state, side.intent), reserved);
    if (paysBackInTime || !touchesSavings) {
      return { ...side, reason: `${side.reason} (meanwhile: ${step.reason})` };
    }
  }
  return null;
}

/** Candidates of one loaded state, generated once and shared by every station's selection. */
const stationCandidateCache = new WeakMap<GoalBotState, Promise<GoalCandidate[]>>();

/** Fresh copies of the candidates; with `stationId`, only of goals that station acts from. */
async function stationCandidates(
  state: GoalBotState,
  profile: BotProfile,
  stationId?: string
): Promise<GoalCandidate[]> {
  let generated = stationCandidateCache.get(state);
  if (!generated) {
    generated = generateGoalCandidates(state, profile);
    stationCandidateCache.set(state, generated);
  }
  return (await generated)
    .filter(
      (candidate) =>
        stationId === undefined ||
        findStationForGoal(state, candidate.targetRef, candidate.goalType, profile)?.id ===
          stationId
    )
    .map((candidate) => ({ ...candidate }));
}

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
  const candidates = await stationCandidates(state, profile, stationId);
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
