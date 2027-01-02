import type { BotProfile } from '../../../lib/db/schema/bot-controllers.js';
import {
  getSpacecraft,
  requirementBlockers,
  requireSpacecraft,
} from '@orions-frontier/game-config';
import { entriesOf, resourceKeys, type ResourceMap } from '@orions-frontier/shared';
import { calcDistance, calcTravelHours } from '../../../lib/travel.js';
import type { GoalBotState, StationSnapshot, GoalResult } from '../goal-state.js';
import type { GoalCandidate } from '../goal-driven-v1.js';
import { GOAL_CATEGORY } from '../goal-driven-v1.js';
import {
  BOT_RESOURCE_PREFERENCE_WEIGHTS,
  canAfford,
  effectiveCargo,
  hasInBuild,
  pickAvailableMinerKey,
  stationModifiers,
  stepTowardSpacecraft,
  travelFactor,
} from './shared.js';
import { flightFuel } from './warp.js';

// ---------------------------------------------------------------------------
// Salvage
// ---------------------------------------------------------------------------

const COLLECTOR_KEY = 'collector';
const COLLECTOR_COST = getSpacecraft(COLLECTOR_KEY)?.costs ?? [];
// Only the research part: stepSalvage raises the Shipyard itself.
const COLLECTOR_RESEARCH = { research: getSpacecraft(COLLECTOR_KEY)?.requirements.research };
const PAYBACK_THRESHOLD = 1.25;

const debrisAmount = (resources: ResourceMap) =>
  entriesOf(resources).reduce((sum, [, amount]) => sum + amount, 0);

/** The salvager a station would send: its best idle one, else the Collector it would build. */
const salvagerKey = (station: StationSnapshot) =>
  pickAvailableMinerKey(station, 'salvager') ?? COLLECTOR_KEY;

/** Estimate the total resource value of a debris field using preference weights. */
function debrisValue(resources: ResourceMap): number {
  return entriesOf(resources).reduce(
    (sum, [key, amount]) => sum + amount * BOT_RESOURCE_PREFERENCE_WEIGHTS[key],
    0
  );
}

function usefulSalvageCargo(
  station: StationSnapshot,
  resources: ResourceMap,
  cargoCapacity: number
): ResourceMap {
  let remainingCargo = cargoCapacity;
  const cargo: ResourceMap = {};
  for (const resourceKey of resourceKeys) {
    const storageRoom = Math.max(
      0,
      station.storageCapacity - (station.resources[resourceKey] ?? 0)
    );
    const amount = Math.min(resources[resourceKey] ?? 0, storageRoom, remainingCargo);
    if (amount <= 0) continue;
    cargo[resourceKey] = amount;
    remainingCargo -= amount;
    if (remainingCargo <= 0) break;
  }
  return cargo;
}

function usefulSalvageValue(
  station: StationSnapshot,
  resources: ResourceMap,
  cargoCapacity: number
): number {
  const cargo = usefulSalvageCargo(station, resources, cargoCapacity);
  return entriesOf(cargo).reduce((sum, [resourceKey, amount]) => {
    const fillRatio =
      station.storageCapacity > 0
        ? (station.resources[resourceKey] ?? 0) / station.storageCapacity
        : 1;
    const localNeedMultiplier = 1 + Math.max(0, 1 - fillRatio);
    return sum + amount * BOT_RESOURCE_PREFERENCE_WEIGHTS[resourceKey] * localNeedMultiplier;
  }, 0);
}

/** Find the best visible asteroid for a station's mining comparison. */
function bestMiningRate(state: GoalBotState, station: StationSnapshot): number {
  const bestAsteroid = state.visibleAsteroids
    .filter((a) => a.remainingAmount > 0)
    .map((a) => ({
      asteroid: a,
      dist: Math.hypot(a.x - station.x, a.y - station.y),
    }))
    .sort((a, b) => a.dist - b.dist || a.asteroid.id.localeCompare(b.asteroid.id))[0];
  if (!bestAsteroid) return 0;

  const mole = getSpacecraft('mole');
  if (!mole) return 0;
  const miningRate = mole.miningRate * stationModifiers(station).miningRate;
  const cargo = effectiveCargo(station, mole.cargo);
  const miningHours = cargo / miningRate;
  const roundTripHours =
    2 * calcTravelHours(bestAsteroid.dist, mole.speed) * travelFactor(station) + miningHours;
  return Math.round(cargo / roundTripHours);
}

function salvageNetRate(
  state: GoalBotState,
  station: StationSnapshot,
  debris: GoalBotState['visibleDebris'][number]
): number {
  const salvager = getSpacecraft(salvagerKey(station));
  if (!salvager) return Number.NEGATIVE_INFINITY;
  const cargo = effectiveCargo(station, salvager.cargo);
  const tripValue = usefulSalvageValue(station, debris.resources, cargo);
  if (tripValue <= 0) return Number.NEGATIVE_INFINITY;
  const distance = Math.hypot(debris.x - station.x, debris.y - station.y);
  const salvageHours =
    Math.min(cargo, debrisAmount(debris.resources)) /
    (salvager.miningRate * stationModifiers(station).miningRate);
  const roundTripHours = Math.max(
    1 / 3_600,
    2 * calcTravelHours(distance, salvager.speed) * travelFactor(station) + salvageHours
  );
  return tripValue / roundTripHours - bestMiningRate(state, station);
}

export function pickBestSalvageStation(
  state: GoalBotState,
  debrisId: string
): StationSnapshot | null {
  const debris = state.visibleDebris.find((candidate) => candidate.id === debrisId);
  if (!debris) return null;
  return (
    [...state.ownStations]
      .map((station) => ({
        station,
        netRate: salvageNetRate(state, station, debris),
        distance: Math.hypot(debris.x - station.x, debris.y - station.y),
      }))
      .filter((candidate) => candidate.netRate > 0)
      .sort(
        (a, b) =>
          b.netRate - a.netRate ||
          a.distance - b.distance ||
          a.station.id.localeCompare(b.station.id)
      )[0]?.station ?? null
  );
}

const salvagingStation = (state: GoalBotState, debrisId: string) =>
  state.ownStations.find((station) =>
    station.miningAssignments.some((assignment) => assignment.asteroidId === debrisId)
  );

/** The station already salvaging the debris, else the most profitable one. */
export const salvageSource = (state: GoalBotState, debrisId: string) =>
  salvagingStation(state, debrisId) ?? pickBestSalvageStation(state, debrisId) ?? undefined;

/** Generate salvage candidates for visible debris fields. */
export function generateSalvageCandidates(
  state: GoalBotState,
  _profile: BotProfile
): GoalCandidate[] {
  const candidates: GoalCandidate[] = [];

  for (const debris of state.visibleDebris) {
    if (debrisValue(debris.resources) <= 0) continue;
    if (salvagingStation(state, debris.id)) continue;
    const station = pickBestSalvageStation(state, debris.id);
    if (!station) continue;

    // A Collector in the shipyard counts as owned; the step waits for it.
    const needsBuild =
      !pickAvailableMinerKey(station, 'salvager') && !hasInBuild(station, COLLECTOR_KEY);
    // The server rejects the build, so the goal would only block and be picked again.
    if (needsBuild && requirementBlockers(COLLECTOR_RESEARCH, station.research, {}).length > 0) {
      continue;
    }
    const hasCapacity = needsBuild ? canAfford(station, COLLECTOR_COST) : true;

    const baseNeed = needsBuild ? 40 : 60;
    candidates.push({
      goalType: 'salvage',
      category: GOAL_CATEGORY.salvage,
      targetRef: `debris:${debris.id}`,
      baseNeed,
      opportunity: Math.round(
        usefulSalvageValue(
          station,
          debris.resources,
          effectiveCargo(station, getSpacecraft(salvagerKey(station))?.cargo ?? 0)
        ) / 10
      ),
      longTermValue: 20,
      commitment: 0,
      cost: needsBuild ? 30 : 10,
      risk: 15,
      blockers: hasCapacity ? 0 : 40,
    });
  }

  return candidates;
}

/** Execute a salvage operation on a visible debris field. */
export async function stepSalvage(
  _state: GoalBotState,
  station: StationSnapshot,
  targetRef: string,
  _profile: BotProfile
): Promise<GoalResult> {
  const [, debrisId = ''] = targetRef.split(':');

  const activeAssignment = station.miningAssignments.find(
    (assignment) => assignment.asteroidId === debrisId
  );
  if (activeAssignment) {
    return {
      type: 'waiting',
      reason: `Salvage at ${debrisId} is ${activeAssignment.status}`,
    };
  }

  // Check if debris is still visible
  const debris = _state.visibleDebris.find((d) => d.id === debrisId);
  if (!debris) {
    return {
      type: 'complete',
      goalType: 'salvage',
      targetRef,
      reason: `Debris field ${debrisId} has been cleared`,
    };
  }

  const idleKey = pickAvailableMinerKey(station, 'salvager');
  if (!idleKey) {
    // Check payback threshold: weighted value per trip ≥ 125% of build cost
    const weightedValue = usefulSalvageValue(
      station,
      debris.resources,
      effectiveCargo(station, getSpacecraft(COLLECTOR_KEY)?.cargo ?? 0)
    );
    const buildCostWeighted = COLLECTOR_COST.reduce(
      (sum, c) => sum + c.amount * BOT_RESOURCE_PREFERENCE_WEIGHTS[c.resourceKey],
      0
    );

    if (weightedValue < buildCostWeighted * PAYBACK_THRESHOLD) {
      return {
        type: 'blocked',
        reason: `Debris weighted value ${weightedValue} below ${PAYBACK_THRESHOLD}x build cost ${buildCostWeighted}`,
      };
    }

    return stepTowardSpacecraft(_state, station, COLLECTOR_KEY, `salvage at debris ${debrisId}`);
  }

  // Idle salvagers mine the debris out like miners their asteroid; one hold each is enough.
  const fleet = station.fleets.find((f) => f.spacecraftKey === idleKey);
  const idle = fleet ? fleet.amount - fleet.lockedAmount : 0;
  const cargo = effectiveCargo(station, getSpacecraft(idleKey)?.cargo ?? 1);
  const salvager = requireSpacecraft(idleKey);
  const minerCount = Math.max(1, Math.min(idle, Math.ceil(debrisAmount(debris.resources) / cargo)));
  return {
    type: 'success',
    intent: {
      type: 'assign_miner',
      stationId: station.id,
      asteroidId: debrisId,
      spacecraftKey: idleKey,
      amount: minerCount,
      warpFuel: flightFuel(_state, station, {
        distance: calcDistance(station, debris),
        speed: salvager.speed,
        crew: salvager.crew * minerCount,
        legs: 2,
      }),
    },
    reason: `Starting salvage at debris ${debrisId} with ${minerCount}x ${idleKey}`,
  };
}
