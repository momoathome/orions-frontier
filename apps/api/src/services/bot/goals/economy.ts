import type { BotProfile } from '../../../lib/db/schema/bot-controllers.js';
import { getSpacecraft, calculateDefenseUpgradeCost } from '@orions-frontier/game-config';
import { buildingKeys, isOneOf, type BuildingKey } from '@orions-frontier/shared';
import type { GoalBotState, StationSnapshot, GoalResult } from '../goal-state.js';
import type { GoalCandidate } from '../goal-driven-v1.js';
import { GOAL_CATEGORY } from '../goal-driven-v1.js';
import { bestMinerInvestment, MAX_MINER_BATCH, nextIncomeCosts } from './investment.js';
import { bestDefenseUpgrade, unlockedFighters } from './military.js';
import { generateResearchCandidates } from './research.js';
import {
  buildingCanUpgrade,
  buildingUpgradeCost,
  canAcquireCosts,
  scannerCouldFindCosts,
  canAfford,
  costValue,
  freeCrewCapacity,
  getHangarLevel,
  hasActiveMining,
  hasFreeBuildSlot,
  hasInBuild,
  hasMinerInBuild,
  hasMinerSupply,
  hasStorageHeadroom,
  hasVisibleAsteroids,
  initialStationId,
  isUpgrading,
  minerCount,
  pickAvailableMinerKey,
  prioritizeStationsForStabilization,
  seeksMoreForeignContact,
  sendMiners,
  stepTowardBuildingLevel,
  stepTowardSpacecraft,
  storageFillRatio,
} from './shared.js';

// ---------------------------------------------------------------------------
// Goal generators — create GoalCandidate for each economic goal
// ---------------------------------------------------------------------------

export function generateStabilizeCandidate(
  state: GoalBotState,
  station: StationSnapshot
): GoalCandidate | null {
  // Check completion: has active mining + warehouse not permanently full
  if (hasActiveMining(station) && hasStorageHeadroom(state, station)) {
    // Station is already stabilized
    return null;
  }

  // A full storage whose next Warehouse level is out of reach is for the other goals to spend.
  const warehouse = buildingUpgradeCost(station, 'warehouse');
  if (
    !hasStorageHeadroom(state, station) &&
    !isUpgrading(station, 'warehouse') &&
    (!buildingCanUpgrade(station, 'warehouse') ||
      (!canAfford(station, warehouse) && !canAcquireCosts(state, station, warehouse)))
  ) {
    return null;
  }

  // Calculate how badly stabilization is needed
  const hasMiner = pickAvailableMinerKey(station) !== null;
  const minerInBuild = hasMinerInBuild(station);
  const isColony = station.id !== initialStationId(state);

  let baseNeed = isColony ? 100 : 80;
  if (hasMiner) baseNeed -= 20;
  if (minerInBuild) baseNeed -= 10;

  return {
    goalType: 'stabilize_station',
    category: GOAL_CATEGORY.stabilize_station,
    targetRef: `station:${station.id}`,
    baseNeed,
    opportunity: hasVisibleAsteroids(state) ? 30 : 0,
    longTermValue: 50,
    commitment: isColony ? 30 : 0,
    cost: hasMiner ? 10 : 30,
    risk: hasMiner ? 10 : 20,
    blockers: hasVisibleAsteroids(state) ? 0 : 40,
  };
}

export function generateIncreaseIncomeCandidate(
  state: GoalBotState,
  station: StationSnapshot,
  profile: BotProfile = 'industrialist'
): GoalCandidate | null {
  const investment = bestMinerInvestment(state, station, profile);
  if (!investment) return null;
  const affordable = canAfford(station, investment.costs);
  if (!affordable && !canAcquireCosts(state, station, investment.costs)) return null;

  return {
    goalType: 'increase_income',
    category: GOAL_CATEGORY.increase_income,
    targetRef: `station:${station.id}`,
    // The sooner it pays for itself, the more urgent: about 75 at one hour, 45 at four, 13 at a day.
    baseNeed: Math.round(90 / (1 + investment.paybackHours / 4)),
    opportunity: 20,
    longTermValue: 60,
    commitment: 0,
    cost: affordable ? 20 : 40,
    risk: 10,
    blockers: 0,
  };
}

/** An upgrade that takes no more than this share of each stock is paid from what lies idle. */
const SURPLUS_SHARE = 0.25;
const SURPLUS_NEED = 15;

/**
 * With plenty in stock and a free construction slot, the cheapest building grows even without a
 * bottleneck: it speeds up construction, research or ships, or shows more. Lowest in need, and
 * never in the way of a Hangar or Shipyard the income waits for.
 */
function surplusUpgrade(
  state: GoalBotState,
  station: StationSnapshot,
  profile: BotProfile
): { key: BuildingKey; need: number } | undefined {
  if (!hasFreeBuildSlot(station)) return undefined;
  const investment = bestMinerInvestment(state, station, profile);
  if (investment && investment.next !== 'ships') return undefined;
  const cheapest = buildingKeys
    .filter((key) => buildingCanUpgrade(station, key) && !isUpgrading(station, key))
    .map((key) => ({ key, costs: buildingUpgradeCost(station, key) }))
    .filter(({ costs }) =>
      costs.every(
        ({ resourceKey, amount }) => amount <= (station.resources[resourceKey] ?? 0) * SURPLUS_SHARE
      )
    )
    .sort((a, b) => costValue(a.costs) - costValue(b.costs) || a.key.localeCompare(b.key))[0];
  return cheapest && { key: cheapest.key, need: SURPLUS_NEED };
}

export function generateIncreaseCapacityCandidate(
  state: GoalBotState,
  station: StationSnapshot,
  profile: BotProfile = 'industrialist'
): GoalCandidate | null {
  // Find the bottleneck: which building is worth upgrading?
  const hangar = getHangarLevel(station);

  const candidates: { key: BuildingKey; need: number }[] = [];

  const storagePressure = storageFillRatio(station);
  const storageTight = hasActiveMining(station) && storagePressure >= 0.85;
  const crewBlocked = freeCrewCapacity(station) <= 0;
  // Capacity goals only exist for an observed bottleneck.
  if (storageTight && buildingCanUpgrade(station, 'warehouse')) {
    candidates.push({
      key: 'warehouse',
      need: Math.min(100, Math.round(50 + storagePressure * 50)),
    });
  }
  if (crewBlocked && buildingCanUpgrade(station, 'hangar')) {
    candidates.push({ key: 'hangar', need: Math.max(45, 70 - hangar * 5) });
  }

  const contactSearch = seeksMoreForeignContact(state, profile);
  const nextDevelopmentCosts = nextIncomeCosts(state, station, profile);
  const hasUnreachableCapacityCost = candidates.some((candidate) => {
    const costs = buildingUpgradeCost(station, candidate.key);
    return (
      !canAfford(station, costs) &&
      !canAcquireCosts(state, station, costs) &&
      scannerCouldFindCosts(state, station, costs)
    );
  });
  const defense = bestDefenseUpgrade(station);
  const defenseCosts = defense
    ? calculateDefenseUpgradeCost(defense.upgradeKey, defense.targetLevel)
    : [];
  const lacksVisibleDefenseResource =
    defenseCosts.length > 0 &&
    !canAfford(station, defenseCosts) &&
    !canAcquireCosts(state, station, defenseCosts) &&
    scannerCouldFindCosts(state, station, defenseCosts);
  const unlockedFighterDefinitions = unlockedFighters(station).flatMap((fighter) => {
    const definition = getSpacecraft(fighter.key);
    return definition ? [definition] : [];
  });
  const lacksVisibleFighterResource =
    unlockedFighterDefinitions.length > 0 &&
    !unlockedFighterDefinitions.some(
      (fighter) =>
        canAfford(station, fighter.costs) || canAcquireCosts(state, station, fighter.costs)
    ) &&
    unlockedFighterDefinitions.some((fighter) =>
      scannerCouldFindCosts(state, station, fighter.costs)
    );
  const lacksVisibleDevelopmentResource =
    nextDevelopmentCosts.length > 0 &&
    !canAfford(station, nextDevelopmentCosts) &&
    !canAcquireCosts(state, station, nextDevelopmentCosts) &&
    scannerCouldFindCosts(state, station, nextDevelopmentCosts);
  if (
    (hasUnreachableCapacityCost ||
      lacksVisibleDevelopmentResource ||
      lacksVisibleDefenseResource ||
      lacksVisibleFighterResource ||
      contactSearch) &&
    buildingCanUpgrade(station, 'scanner')
  ) {
    candidates.push({
      key: 'scanner',
      need: contactSearch ? 85 : 70,
    });
  }

  const actionable = candidates.filter(
    (candidate) =>
      !isUpgrading(station, candidate.key) &&
      (canAfford(station, buildingUpgradeCost(station, candidate.key)) ||
        canAcquireCosts(state, station, buildingUpgradeCost(station, candidate.key)))
  );
  // Pick the highest-need reachable bottleneck.
  const best =
    actionable.sort((a, b) => b.need - a.need || a.key.localeCompare(b.key))[0] ??
    surplusUpgrade(state, station, profile);
  if (!best) return null;

  return {
    goalType: 'increase_capacity',
    category: GOAL_CATEGORY.increase_capacity,
    targetRef: `station:${station.id}:${best.key}`,
    baseNeed: best.need,
    opportunity: 10,
    longTermValue: 30,
    commitment: 0,
    cost: 20,
    risk: 5,
    blockers: 0,
  };
}

/** Generate all economic candidates across all stations. */
export function generateEconomicCandidates(
  state: GoalBotState,
  profile: BotProfile = 'industrialist'
): GoalCandidate[] {
  const candidates: GoalCandidate[] = [];

  const sorted = prioritizeStationsForStabilization(state);

  for (const station of sorted) {
    const s = generateStabilizeCandidate(state, station);
    if (s) candidates.push(s);

    const inc = generateIncreaseIncomeCandidate(state, station, profile);
    if (inc) candidates.push(inc);
    if (!hasMinerSupply(station)) continue;

    const cap = generateIncreaseCapacityCandidate(state, station, profile);
    if (cap) candidates.push(cap);

    // Research candidates per station
    const researchCands = generateResearchCandidates(state, station, profile);
    candidates.push(...researchCands);
  }

  return candidates;
}

// ---------------------------------------------------------------------------
// Step executors — determine next action toward an economic goal
// ---------------------------------------------------------------------------

/** Execute the next step for stabilize_station. */
export async function stepStabilizeStation(
  state: GoalBotState,
  station: StationSnapshot,
  _profile: BotProfile
): Promise<GoalResult> {
  if (!hasStorageHeadroom(state, station)) {
    return stepTowardBuildingLevel(state, station, 'warehouse', 'mining deliveries');
  }
  if (hasActiveMining(station)) {
    return {
      type: 'complete',
      goalType: 'stabilize_station',
      targetRef: `station:${station.id}`,
      reason: `${station.name} has an active mining assignment`,
    };
  }

  const availableMinerKey = pickAvailableMinerKey(station);
  if (availableMinerKey) {
    return (
      sendMiners(state, station, availableMinerKey, 'a stable income') ??
      stepTowardBuildingLevel(state, station, 'scanner', 'a mineable asteroid')
    );
  }

  if (minerCount(station) === 0) {
    if (hasMinerInBuild(station)) {
      return { type: 'waiting', reason: `Waiting for first miner at ${station.name}` };
    }
    return stepTowardSpacecraft(state, station, 'mole', 'mining');
  }

  if (
    station.fleets.some(
      (fleet) => getSpacecraft(fleet.spacecraftKey)?.role === 'miner' && fleet.lockedAmount > 0
    ) &&
    (station.trips.some((trip) => trip.status === 'traveling') || station.missions.length > 0)
  ) {
    return { type: 'waiting', reason: `Waiting for a Mole to return to ${station.name}` };
  }

  return { type: 'blocked', reason: `Cannot stabilize ${station.name}` };
}

/** Execute the next step for increase_income: the miners that pay for themselves soonest. */
export async function stepIncreaseIncome(
  state: GoalBotState,
  station: StationSnapshot,
  profile: BotProfile
): Promise<GoalResult> {
  const investment = bestMinerInvestment(state, station, profile);
  if (!investment) {
    return {
      type: 'complete',
      goalType: 'increase_income',
      targetRef: `station:${station.id}`,
      reason: `No further miner pays for itself in time at ${station.name}`,
    };
  }
  const { spacecraftKey, amount, next } = investment;
  const purpose = `income, paid back in ${investment.paybackHours.toFixed(1)} h`;
  if (next !== 'ships') return stepTowardBuildingLevel(state, station, next, purpose);
  // The last crew is filling up: the Hangar can already grow while the Shipyard works.
  if (
    hasInBuild(station, spacecraftKey) &&
    amount < MAX_MINER_BATCH &&
    canAfford(station, buildingUpgradeCost(station, 'hangar'))
  ) {
    const hangar = stepTowardBuildingLevel(state, station, 'hangar', purpose);
    if (hangar.type === 'success') return hangar;
  }
  return stepTowardSpacecraft(state, station, spacecraftKey, purpose, amount);
}

/**
 * Execute the next step for increase_capacity.
 */
export async function stepIncreaseCapacity(
  _state: GoalBotState,
  station: StationSnapshot,
  targetRef: string,
  profile: BotProfile
): Promise<GoalResult> {
  // targetRef format: station:<id>:<buildingKey>
  const parts = targetRef.split(':');
  const buildingKey = parts[2];
  if (!buildingKey) {
    return {
      type: 'complete',
      goalType: 'increase_capacity',
      targetRef,
      reason: 'No building key in target',
    };
  }
  if (!isOneOf(buildingKeys, buildingKey)) {
    return {
      type: 'blocked',
      reason: `Unknown capacity building: ${buildingKey}`,
    };
  }

  if (isUpgrading(station, buildingKey)) {
    return {
      type: 'waiting',
      reason: `Waiting for ${buildingKey} upgrade at ${station.name}`,
    };
  }

  const currentBottleneck = generateIncreaseCapacityCandidate(_state, station, profile);
  if (currentBottleneck?.targetRef !== targetRef) {
    return {
      type: 'complete',
      goalType: 'increase_capacity',
      targetRef,
      reason: `${buildingKey} is no longer the highest reachable capacity bottleneck at ${station.name}`,
    };
  }

  return stepTowardBuildingLevel(_state, station, buildingKey, 'capacity');
}
