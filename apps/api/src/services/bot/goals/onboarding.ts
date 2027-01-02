import type { BotProfile } from '../../../lib/db/schema/bot-controllers.js';
import { researchBlockers } from '@orions-frontier/game-config';
import type { ResearchKey } from '@orions-frontier/shared';
import type { GoalBotState, StationSnapshot, GoalResult } from '../goal-state.js';
import type { GoalCandidate } from '../goal-driven-v1.js';
import { GOAL_CATEGORY } from '../goal-driven-v1.js';
import { droneCost, generateExploreSectorCandidate, stepExploreSector } from './expansion.js';
import { highestBuildingLevels, stepResearchTechnology } from './research.js';
import {
  hasMinerInBuild,
  hoursUntilAffordable,
  initialStationId,
  minerCount,
  pickAvailableMinerKey,
  primaryResource,
  stepTowardBuildingLevel,
  stepTowardSpacecraft,
} from './shared.js';

const PURPOSE = 'beginner mission';

/** A mission this close to being paid still goes first; a longer wait competes with the economy. */
const MISSION_WAIT_HOURS = 1;

/**
 * The current beginner mission. Its rewards fund the next step, so it goes ahead of every other
 * goal as long as its next step is at hand; while it would only save up, the economy may grow
 * first. A done mission waits for its claim at the start of the tick and adds no goal.
 */
export async function generateOnboardingCandidate(
  state: GoalBotState,
  profile: BotProfile
): Promise<GoalCandidate | null> {
  const mission = state.onboarding;
  const home = state.ownStations.find((station) => station.id === initialStationId(state));
  // Joining an alliance is optional; the claim skips it.
  if (!mission || mission.done || mission.key === 'join_alliance' || !home) return null;
  const targetRef = `station:${home.id}:${mission.key}`;
  const step = await stepOnboardingMission(state, home, targetRef, profile);
  const atHand =
    step.type === 'saving'
      ? hoursUntilAffordable(state, home, step.costs) <= MISSION_WAIT_HOURS
      : step.type !== 'blocked';
  return {
    goalType: 'onboarding_mission',
    category: GOAL_CATEGORY.onboarding_mission,
    targetRef,
    baseNeed: atHand ? 100 : 40,
    opportunity: atHand ? 100 : 20,
    longTermValue: 60,
    commitment: 0,
    cost: 0,
    risk: 0,
    blockers: 0,
  };
}

/** The research to start for `key`: the first missing research prerequisite, depth first. */
function researchStepToward(state: GoalBotState, key: ResearchKey, level = 1): string {
  const missing = researchBlockers(key, state.research.levels, highestBuildingLevels(state)).find(
    (blocker) => blocker.type === 'research'
  );
  return missing?.type === 'research'
    ? researchStepToward(state, missing.key, missing.level)
    : `${key}:${level}`;
}

async function stepResearch(
  state: GoalBotState,
  station: StationSnapshot,
  key: ResearchKey,
  profile: BotProfile
): Promise<GoalResult> {
  const target = `tech:${station.id}:${researchStepToward(state, key)}`;
  const step = await stepResearchTechnology(state, station, target, profile);
  // A finished prerequisite is no end of the mission; the next tick picks the next research.
  return step.type === 'complete' ? { type: 'waiting', reason: step.reason } : step;
}

/**
 * Every miner is busy on one resource: recall one so it can go to a second. A free miner or a
 * running recall already leads there.
 */
function recallForSpread(state: GoalBotState, station: StationSnapshot): GoalResult | null {
  const active = station.miningAssignments.filter((assignment) => assignment.assignedAmount > 0);
  const resources = new Set(
    active.map((assignment) =>
      primaryResource(state.visibleAsteroids.find((a) => a.id === assignment.asteroidId))
    )
  );
  if (
    resources.size !== 1 ||
    pickAvailableMinerKey(station) !== null ||
    active.some((assignment) => assignment.recallRequestedAmount > 0)
  ) {
    return null;
  }
  const [assignment] = active;
  if (!assignment) return null;
  return {
    type: 'success',
    intent: {
      type: 'recall_miner',
      stationId: station.id,
      assignmentId: assignment.id,
      asteroidId: assignment.asteroidId,
    },
    reason: `Recalling a ${assignment.spacecraftKey} at ${station.name} to mine a second resource`,
  };
}

export async function stepOnboardingMission(
  state: GoalBotState,
  station: StationSnapshot,
  targetRef: string,
  profile: BotProfile
): Promise<GoalResult> {
  const key = targetRef.split(':')[2];
  const mission = state.onboarding;
  if (mission?.key !== key || !mission || mission.done) {
    return {
      type: 'complete',
      goalType: 'onboarding_mission',
      targetRef,
      reason: `Beginner mission ${key} is done`,
    };
  }

  switch (mission.key) {
    case 'assign_miner':
    case 'first_delivery':
      // Urgent maintenance assigns the free Mole; the first cargo is then on its way.
      return { type: 'waiting', reason: `Waiting for the first mining delivery (${key})` };
    case 'warehouse_2':
      return stepTowardBuildingLevel(state, station, 'warehouse', PURPOSE);
    case 'shipyard_2':
      return stepTowardBuildingLevel(state, station, 'shipyard', PURPOSE);
    case 'scanner_3':
      return stepTowardBuildingLevel(state, station, 'scanner', PURPOSE);
    case 'spread_miners':
      // A free Mole goes to a resource no miner mines yet (selectBestAsteroid).
      if (minerCount(station) + Number(hasMinerInBuild(station)) < 2) {
        return stepTowardSpacecraft(state, station, 'mole', PURPOSE);
      }
      return (
        recallForSpread(state, station) ?? {
          type: 'waiting',
          reason: 'Waiting for miners on two resources',
        }
      );
    case 'first_research':
      return stepResearch(state, station, 'extraction_algorithms', profile);
    case 'first_defense':
      return (state.research.levels.weapons ?? 0) < 1
        ? stepResearch(state, station, 'weapons', profile)
        : stepTowardSpacecraft(state, station, 'merlin', PURPOSE);
    case 'spectral_analysis':
    case 'long_range_survey':
    case 'colony_logistics':
      return stepResearch(state, station, mission.key, profile);
    case 'first_expedition': {
      const explore = await generateExploreSectorCandidate(state, station, profile, true);
      return explore
        ? stepExploreSector(state, station, explore.targetRef, profile)
        : {
            type: 'saving',
            reason: 'Saving for a Voyager drone for the first expedition',
            costs: droneCost(state),
          };
    }
    case 'join_alliance':
      return { type: 'blocked', reason: 'Joining an alliance is optional' };
  }
}
