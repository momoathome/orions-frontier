import type { BotProfile } from '../../../lib/db/schema/bot-controllers.js';
import {
  calculateResearchCost,
  getBuilding,
  getResearchDefinition,
  requirementBlockers,
  researchBlockers,
  researchDefinitions,
  researchModifiers,
  requireSpacecraft,
} from '@orions-frontier/game-config';
import type {
  BuildingKey,
  BuildingLevels,
  RequirementBlocker,
  ResearchKey,
  ResearchLane,
  ResourceKey,
} from '@orions-frontier/shared';
import type { GoalBotState, StationSnapshot, GoalResult, ResourceCost } from '../goal-state.js';
import type { GoalCandidate } from '../goal-driven-v1.js';
import { GOAL_CATEGORY } from '../goal-driven-v1.js';
import { unlockedFighters, wasRecentlyAttacked } from './military.js';
import {
  assignMinerTowardCosts,
  buildingCanUpgrade,
  buildingUpgradeCost,
  canAcquireCosts,
  canAfford,
  costValue,
  hasActiveMining,
  incomeValue,
  isUpgrading,
  stationBuildingLevels,
  stationPace,
  stepTowardBuildingLevel,
} from './shared.js';

// ---------------------------------------------------------------------------
// Research goal — candidate generation and step execution
// ---------------------------------------------------------------------------

/** How much each profile cares about a research lane. */
const LANE_WEIGHT: Record<BotProfile, Record<ResearchLane, number>> = {
  technocrat: { extraction: 1.2, sensors: 1.2, engineering: 1.2, military: 1.2 },
  industrialist: { extraction: 1.2, sensors: 0.6, engineering: 1.1, military: 0.6 },
  pioneer: { extraction: 0.8, sensors: 1.2, engineering: 0.8, military: 0.6 },
  warlord: { extraction: 0.7, sensors: 0.6, engineering: 0.7, military: 1.3 },
};

/** Research that makes a resource visible and mineable. */
const RESOURCE_RESEARCH: Partial<Record<ResourceKey, ResearchKey>> = {
  kyber_crystal: 'spectral_analysis',
  astatine: 'deep_spectral_analysis',
};

/** Gates and level caps use the highest building levels across all own stations. */
export function highestBuildingLevels(state: GoalBotState): BuildingLevels {
  const levels: BuildingLevels = {};
  for (const station of state.ownStations) {
    for (const building of station.buildings) {
      levels[building.buildingKey] = Math.max(levels[building.buildingKey] ?? 0, building.level);
    }
  }
  return levels;
}

const isBuildingBlocker = (blocker: RequirementBlocker) =>
  blocker.type === 'lab_cap' || blocker.type === 'building';

/** The building a gate waits on, raised where it is highest: the gate counts the highest level. */
function gateUpgrade(
  state: GoalBotState,
  station: StationSnapshot,
  blockers: RequirementBlocker[]
) {
  const blocker = blockers[0];
  const buildingKey: BuildingKey = blocker?.type === 'building' ? blocker.key : 'laboratory';
  const levelAt = (own: StationSnapshot) => stationBuildingLevels(own)[buildingKey] ?? 0;
  const target = state.ownStations.reduce(
    (best, own) => (levelAt(own) > levelAt(best) ? own : best),
    station
  );
  return { buildingKey, target, costs: buildingUpgradeCost(target, buildingKey) };
}

/** Without a way to pay where it is built, the goal could only block until transport exists. */
const canFundGate = (state: GoalBotState, gate: ReturnType<typeof gateUpgrade>) =>
  isUpgrading(gate.target, gate.buildingKey) ||
  canAfford(gate.target, gate.costs) ||
  (hasActiveMining(gate.target) && canAcquireCosts(state, gate.target, gate.costs));

/**
 * Research that unblocks a goal: the Titan and Collector, a first fighter, the resources the next
 * Warehouse or Hangar needs, and expansion past its limits. Each need is walked back through its research prerequisites.
 */
function unlockNeeds(state: GoalBotState, station: StationSnapshot): Set<ResearchKey> {
  const levels = state.research.levels;
  const highest = highestBuildingLevels(state);
  const needs = new Set<ResearchKey>();
  const visit = (key: ResearchKey) => {
    if (needs.has(key)) return;
    needs.add(key);
    for (const blocker of researchBlockers(key, levels, highest)) {
      if (blocker.type === 'research') visit(blocker.key);
    }
  };

  const buildings = stationBuildingLevels(station);
  const wanted = ['titan', 'collector', ...(unlockedFighters(station).length ? [] : ['merlin'])];
  // Research comes first; the owning goal adds a missing building once the research stands.
  for (const key of wanted) {
    const blockers = requirementBlockers(requireSpacecraft(key).requirements, levels, buildings);
    for (const blocker of blockers) if (blocker.type === 'research') visit(blocker.key);
  }
  const modifiers = researchModifiers(levels);
  // Storage and crew grow on only with resources the scanners cannot show yet.
  for (const building of ['warehouse', 'hangar'] as const) {
    if (!buildingCanUpgrade(station, building)) continue;
    for (const { resourceKey } of buildingUpgradeCost(station, building)) {
      const unlock = RESOURCE_RESEARCH[resourceKey];
      if (unlock && !modifiers.visibleResources.includes(resourceKey)) visit(unlock);
    }
  }
  if (!modifiers.canExplore) visit('long_range_survey');
  else if (
    state.ownStations.length >= modifiers.stationLimit &&
    state.ownStations.length < stationPace(state)
  ) {
    // Past Colony Logistics only the Frontier Charter raises the limit further.
    visit(levels.colony_logistics ? 'frontier_charter' : 'colony_logistics');
  }
  return needs;
}

/** Hours until the extra income of one more level has paid its bill; Infinity without any. */
function researchPaybackHours(
  state: GoalBotState,
  key: ResearchKey,
  costs: readonly ResourceCost[]
): number {
  const levels = { ...state.research.levels, [key]: (state.research.levels[key] ?? 0) + 1 };
  const modifiers = researchModifiers(levels);
  const gain = state.ownStations.reduce(
    (sum, own) => sum + incomeValue(state, own, modifiers) - incomeValue(state, own),
    0
  );
  return gain > 0 ? costValue(costs) / gain : Infinity;
}

export function generateResearchCandidates(
  state: GoalBotState,
  station: StationSnapshot,
  profile: BotProfile = 'technocrat'
): GoalCandidate[] {
  if (state.research.active.length >= state.research.slots) return [];
  const hasIncome = hasActiveMining(station);
  const buildings = highestBuildingLevels(state);
  const needs = unlockNeeds(state, station);
  const threatened = state.ownStations.some((own) => wasRecentlyAttacked(state, own, state.now));
  const candidates: GoalCandidate[] = [];

  for (const def of researchDefinitions) {
    if (state.research.active.includes(def.key)) continue;
    const need = needs.has(def.key);
    const blockers = researchBlockers(def.key, state.research.levels, buildings);
    // A needed step that only waits on a building still counts; the step upgrades that building.
    if (blockers.length > 0 && !(need && blockers.every(isBuildingBlocker))) continue;
    if (blockers.length > 0 && !canFundGate(state, gateUpgrade(state, station, blockers))) continue;
    const level = (state.research.levels[def.key] ?? 0) + 1;
    const costs = calculateResearchCost(def.key, level);
    const affordable = canAfford(station, costs);
    if (!affordable && (!hasIncome || !canAcquireCosts(state, station, costs))) continue;

    // What raises the income counts by its payback; for the rest early levels pay off most.
    // Unlocking something the bot wants counts extra.
    const payback = researchPaybackHours(state, def.key, costs);
    const value = Number.isFinite(payback) ? 80 / (1 + payback / 12) : 40 / level;
    const score = Math.min(
      100,
      Math.round(
        (value + (need ? 30 : 0) + (threatened && def.lane === 'military' ? 20 : 0)) *
          LANE_WEIGHT[profile][def.lane]
      )
    );
    if (score <= 0) continue;
    candidates.push({
      goalType: 'research_technology',
      category: GOAL_CATEGORY.research_technology,
      targetRef: `tech:${station.id}:${def.key}:${level}`,
      baseNeed: affordable ? score : Math.round(score / 2),
      opportunity: affordable ? 30 : 10,
      longTermValue: score,
      commitment: 0,
      // Into the 0-100 cost scale: a Tier 2 step lands near 40, but never more than the share of
      // the stock it takes, or a rich station would find every later tier too expensive.
      cost: Math.round(
        Math.min(
          100,
          costs.reduce((sum, cost) => sum + cost.amount, 0) / 50,
          ...(affordable
            ? [
                Math.max(
                  ...costs.map((c) => (100 * c.amount) / (station.resources[c.resourceKey] ?? 1))
                ),
              ]
            : [])
        )
      ),
      risk: 5,
      blockers: 0,
    });
  }

  return candidates;
}

export async function stepResearchTechnology(
  state: GoalBotState,
  station: StationSnapshot,
  targetRef: string,
  _profile: BotProfile
): Promise<GoalResult> {
  // targetRef format: tech:<stationId>:<key>:<level>
  const [, , techKey, levelPart] = targetRef.split(':');
  const def = techKey ? getResearchDefinition(techKey) : undefined;
  const level = Number(levelPart);
  if (!def || !Number.isInteger(level)) {
    return {
      type: 'blocked',
      reason: `Invalid research target: ${targetRef}`,
    };
  }

  if ((state.research.levels[def.key] ?? 0) >= level) {
    return {
      type: 'complete',
      goalType: 'research_technology',
      targetRef,
      reason: `${def.name} ${level} completed`,
    };
  }
  if (state.research.active.includes(def.key)) {
    return {
      type: 'waiting',
      reason: `Waiting for ${def.name} ${level}`,
    };
  }
  if (state.research.active.length >= state.research.slots) {
    return { type: 'waiting', reason: 'Waiting for a research slot' };
  }

  const blockers = researchBlockers(def.key, state.research.levels, highestBuildingLevels(state));
  if (blockers.length > 0) {
    // Only buildings are in the bot's hands; missing research or a maxed level ends the goal.
    if (!blockers.every(isBuildingBlocker)) {
      return { type: 'blocked', reason: `${def.name} is locked` };
    }
    const { buildingKey, target, costs } = gateUpgrade(state, station, blockers);
    const name = getBuilding(buildingKey).name;
    if (isUpgrading(target, buildingKey)) {
      return {
        type: 'waiting',
        reason: `Waiting for ${name} for ${def.name}`,
      };
    }
    if (canAfford(target, costs)) {
      return {
        type: 'success',
        intent: { type: 'upgrade_building', stationId: target.id, buildingKey },
        reason: `Upgrading ${name} for ${def.name}`,
      };
    }
    const supply = assignMinerTowardCosts(state, target, costs, `${name} for ${def.name}`);
    if (supply) return supply;
    return hasActiveMining(target) && canAcquireCosts(state, target, costs)
      ? { type: 'saving', reason: `Saving for ${name} required by ${def.name}`, costs }
      : { type: 'blocked', reason: `${name} resources for ${def.name} are not reachable` };
  }

  const costs = calculateResearchCost(def.key, level);
  // A bill larger than the storage needs a bigger warehouse first; saving alone never gets there.
  if (
    costs.some((cost) => cost.amount > station.storageCapacity) &&
    buildingCanUpgrade(station, 'warehouse')
  ) {
    return stepTowardBuildingLevel(state, station, 'warehouse', `the ${def.name} bill`);
  }
  if (!canAfford(station, costs)) {
    const reachable = hasActiveMining(station) && canAcquireCosts(state, station, costs);
    const supply = assignMinerTowardCosts(state, station, costs, def.name);
    if (supply) return supply;
    return reachable
      ? { type: 'saving', reason: `Saving resources for ${def.name}`, costs }
      : { type: 'blocked', reason: `Resources for ${def.name} are not reachable` };
  }

  return {
    type: 'success',
    intent: { type: 'start_research', stationId: station.id, technologyKey: def.key },
    reason: `Starting research ${def.name} ${level}`,
  };
}
