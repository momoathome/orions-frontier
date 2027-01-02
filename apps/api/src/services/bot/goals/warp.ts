import {
  requireSpacecraft,
  researchModifiers,
  WARP,
  warpCost,
  type ResearchModifiers,
} from '@orions-frontier/game-config';
import { entriesOf } from '@orions-frontier/shared';
import { calculateMiningCycle } from '../../../lib/mining-cycle.js';
import { calcDistance, calcTravelHours } from '../../../lib/travel.js';
import type { GoalBotState, StationSnapshot } from '../goal-state.js';
import { BOT_RESOURCE_PREFERENCE_WEIGHTS, STRENGTH_PARAMS } from '../profiles.js';

// Hydrogenium against time: when a bot warps. It pays what a player pays, and what a goal saves
// for stays in stock.

type Asteroid = GoalBotState['visibleAsteroids'][number];

/** Hydrogenium the station may burn: its stock without what its goal has saved up. */
export function spareFuel(state: GoalBotState, station: StationSnapshot): number {
  if (!researchModifiers(station.research).warpDrive) return 0;
  const saved = state.savings?.get(station.id) ?? [];
  return saved
    .filter(({ resourceKey }) => resourceKey === 'hydrogenium')
    .reduce((left, { amount }) => left - amount, station.resources.hydrogenium ?? 0);
}

/** Ore one ship of a group brings home per hour, and the Hydrogenium it burns for that. */
export function miningRate(
  station: StationSnapshot,
  asteroid: Asteroid,
  spacecraftKey: string,
  warp: boolean,
  modifiers: ResearchModifiers = researchModifiers(station.research)
): { delivery: number; fuel: number } {
  const ship = requireSpacecraft(spacecraftKey);
  const distance = calcDistance(station, asteroid);
  const cycle = calculateMiningCycle({
    distance,
    speed: ship.speed * modifiers.speed * (warp ? WARP.SPEED : 1),
    miningRate: ship.miningRate * modifiers.miningRate,
    cargoCapacity: ship.cargo * modifiers.cargo,
    minerCount: 1,
    remainingAmount: asteroid.remainingAmount,
  });
  return {
    delivery: cycle.deliveryPerHourPerMiner,
    fuel: warp ? warpCost(distance, ship.crew, 2) / cycle.roundTripHours : 0,
  };
}

/** Weighted value of a unit mined there; what the storage cannot take is worth nothing. */
export const oreValue = (station: StationSnapshot, asteroid: Asteroid): number =>
  entriesOf(asteroid.remainingByResource).reduce(
    (sum, [key, amount]) =>
      (station.resources[key] ?? 0) < station.storageCapacity
        ? sum + (amount / asteroid.remainingAmount) * BOT_RESOURCE_PREFERENCE_WEIGHTS[key]
        : sum,
    0
  );

/** Whether the ore that warp adds per hour is worth more than the Hydrogenium it burns. */
export function warpPays(
  station: StationSnapshot,
  asteroid: Asteroid,
  spacecraftKey: string,
  modifiers: ResearchModifiers = researchModifiers(station.research)
): boolean {
  const rate = (warp: boolean) => miningRate(station, asteroid, spacecraftKey, warp, modifiers);
  const warped = rate(true);
  return (
    (warped.delivery - rate(false).delivery) * modifiers.yield * oreValue(station, asteroid) >
    warped.fuel * BOT_RESOURCE_PREFERENCE_WEIGHTS.hydrogenium
  );
}

/** What a station may burn: now, and per hour from its mining after the groups already at warp. */
export interface FuelBudget {
  spare: number;
  perHour: number;
}

/**
 * Hydrogenium for the first round trip of a mining group that should warp; undefined if it flies
 * without, as the Hydrogenium must last until the bot looks in again.
 */
export function miningFuel(
  state: GoalBotState,
  station: StationSnapshot,
  asteroid: Asteroid,
  spacecraftKey: string,
  amount: number,
  budget: FuelBudget
): number | undefined {
  if (budget.spare <= 0 || !warpPays(station, asteroid, spacecraftKey)) return undefined;
  const { crew } = requireSpacecraft(spacecraftKey);
  const first = warpCost(calcDistance(station, asteroid), crew * amount, 2);
  const perHour = miningRate(station, asteroid, spacecraftKey, true).fuel * amount;
  const untilNextVisit = STRENGTH_PARAMS[state.strength].visitEveryHours;
  const lasts =
    first <= budget.spare && budget.spare + (budget.perHour - perHour) * untilNextVisit >= 0;
  return lasts ? first : undefined;
}

/**
 * Hydrogenium to warp a single flight; undefined if it flies without. Like the departure dialogs
 * of the players it warps from 15 minutes of flight on, or always if the flight is `urgent`.
 */
export function flightFuel(
  state: GoalBotState,
  station: StationSnapshot,
  flight: {
    distance: number;
    speed: number;
    crew: number;
    legs: 1 | 2;
    /** Hydrogenium the flight takes along or costs besides. */
    alsoSpent?: number | undefined;
    urgent?: boolean;
  }
): number | undefined {
  const speed = flight.speed * researchModifiers(station.research).speed;
  if (!flight.urgent && calcTravelHours(flight.distance, speed) * 60 < WARP.AUTO_MINUTES) {
    return undefined;
  }
  const fuel = warpCost(flight.distance, flight.crew, flight.legs);
  const affordable = fuel + (flight.alsoSpent ?? 0) <= spareFuel(state, station);
  return fuel > 0 && affordable ? fuel : undefined;
}
