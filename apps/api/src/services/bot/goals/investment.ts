import type { BotProfile } from '../../../lib/db/schema/bot-controllers.js';
import {
  calculateCrewCapacity,
  calculateCrewUsage,
  canMineAsteroid,
  getSpacecraft,
  requirementBlockers,
  requireSpacecraft,
  spacecrafts,
} from '@orions-frontier/game-config';
import { entriesOf } from '@orions-frontier/shared';
import { calculateMiningCycle } from '../../../lib/mining-cycle.js';
import { calcDistance } from '../../../lib/travel.js';
import type { GoalBotState, StationSnapshot } from '../goal-state.js';
import { botTrait, PROFILE_PARAMS, STRENGTH_PARAMS } from '../profiles.js';
import {
  BOT_RESOURCE_PREFERENCE_WEIGHTS,
  buildingCanUpgrade,
  buildingUpgradeCost,
  canAcquireCosts,
  canAfford,
  costValue,
  effectiveCargo,
  freeCrewCapacity,
  getHangarLevel,
  hasIdleMiners,
  minerCount,
  stationBuildingLevels,
  stationModifiers,
  type ResourceCost,
} from './shared.js';

// ---------------------------------------------------------------------------
// Investment: what one more miner brings and when it has paid for itself
// ---------------------------------------------------------------------------

/** A deposit should feed its miners this long; a shorter life lowers what one more is worth. */
const DEPOSIT_LIFE_HOURS = 24;
/** Miners per order: large enough to matter, small enough that the first ones earn meanwhile. */
export const MAX_MINER_BATCH = 10;

const MINERS = spacecrafts.filter((spacecraft) => spacecraft.role === 'miner');

/** Weighted resources per hour one more ship of this type brings from the best deposit. */
export function minerYield(
  state: GoalBotState,
  station: StationSnapshot,
  spacecraftKey: string
): number {
  const ship = requireSpacecraft(spacecraftKey);
  const modifiers = stationModifiers(station);
  const working = new Map<string, number>();
  for (const assignment of state.ownStations.flatMap((own) => own.miningAssignments)) {
    const capacity =
      assignment.assignedAmount * (getSpacecraft(assignment.spacecraftKey)?.cargo ?? 0);
    working.set(assignment.asteroidId, (working.get(assignment.asteroidId) ?? 0) + capacity);
  }
  return state.visibleAsteroids.reduce((best, asteroid) => {
    if (
      asteroid.remainingAmount <= 0 ||
      !canMineAsteroid(spacecraftKey, asteroid.size, asteroid.kind)
    ) {
      return best;
    }
    const perShip = calculateMiningCycle({
      distance: calcDistance(station, asteroid),
      speed: ship.speed * modifiers.speed,
      miningRate: ship.miningRate * modifiers.miningRate,
      cargoCapacity: effectiveCargo(station, ship.cargo),
      minerCount: 1,
      remainingAmount: asteroid.remainingAmount,
    }).deliveryPerHourPerMiner;
    const value = entriesOf(asteroid.remainingByResource).reduce(
      (sum, [key, amount]) =>
        (station.resources[key] ?? 0) < station.storageCapacity
          ? sum + (amount / asteroid.remainingAmount) * BOT_RESOURCE_PREFERENCE_WEIGHTS[key]
          : sum,
      0
    );
    // Ships already there, counted in ships of this type, use the deposit up together with it.
    const crowd = 1 + (working.get(asteroid.id) ?? 0) / ship.cargo;
    const life = asteroid.remainingAmount / (perShip * crowd);
    return Math.max(best, perShip * value * Math.min(1, life / DEPOSIT_LIFE_HOURS));
  }, 0);
}

/** Share of the crew for miners; the rest stays free for warships, Settlers and freighters. */
const minerCrewShare = (state: GoalBotState, profile: BotProfile) =>
  Math.min(0.85, PROFILE_PARAMS[profile].minerCrewShare * botTrait(state.userId, 'minerCrew'));

function minerCrewRoom(station: StationSnapshot, share: number): number {
  const isMiner = (ship: { spacecraftKey: string }) =>
    getSpacecraft(ship.spacecraftKey)?.role === 'miner';
  const capacity = calculateCrewCapacity(getHangarLevel(station), stationModifiers(station).crew);
  const used =
    calculateCrewUsage(station.fleets.filter(isMiner)) +
    calculateCrewUsage(station.builds.filter(isMiner));
  return Math.min(freeCrewCapacity(station), Math.floor(capacity * share) - used);
}

export interface MinerInvestment {
  spacecraftKey: string;
  /** Ships that still fit; 0 if the Hangar comes first. */
  amount: number;
  paybackHours: number;
  /** What the next step costs: one ship, or the building it waits for. */
  costs: readonly ResourceCost[];
  next: 'ships' | 'hangar' | 'shipyard';
}

/**
 * The miner purchase that pays for itself soonest, or null if none does within the horizon
 * of its profile and strength. Each ship also carries its share of the next Hangar level, so a crew-efficient ship
 * wins once crew is what is short.
 */
export function bestMinerInvestment(
  state: GoalBotState,
  station: StationSnapshot,
  profile: BotProfile
): MinerInvestment | null {
  if (hasIdleMiners(station)) return null;
  const modifiers = stationModifiers(station);
  const share = minerCrewShare(state, profile);
  const hangar = getHangarLevel(station);
  const hangarCosts = buildingUpgradeCost(station, 'hangar');
  const hangarOpen = buildingCanUpgrade(station, 'hangar');
  const addedCrew =
    (calculateCrewCapacity(hangar + 1, modifiers.crew) -
      calculateCrewCapacity(hangar, modifiers.crew)) *
    share;
  const crewValue = hangarOpen && addedCrew > 0 ? costValue(hangarCosts) / addedCrew : 0;
  const room = minerCrewRoom(station, share);
  const horizon =
    Math.min(
      PROFILE_PARAMS[profile].paybackHorizonHours,
      STRENGTH_PARAMS[state.strength].maxPaybackHours
    ) * botTrait(state.userId, 'paybackHorizon');
  const shipyardCosts = buildingUpgradeCost(station, 'shipyard');

  const options = MINERS.flatMap((ship): MinerInvestment[] => {
    const blockers = requirementBlockers(
      ship.requirements,
      station.research,
      stationBuildingLevels(station)
    );
    // Missing research belongs to the research goal.
    if (blockers.some((blocker) => blocker.type !== 'building')) return [];
    const fits = Math.floor(Math.max(0, room) / ship.crew);
    if (fits === 0 && !hangarOpen) return [];
    const perHour = minerYield(state, station, ship.key);
    if (perHour <= 0) return [];
    const next = blockers.length > 0 ? 'shipyard' : fits === 0 ? 'hangar' : 'ships';
    // A Shipyard level serves every later ship too; a batch of them carries it here.
    const shipyardShare = next === 'shipyard' ? costValue(shipyardCosts) / MAX_MINER_BATCH : 0;
    return [
      {
        spacecraftKey: ship.key,
        amount: Math.min(fits, MAX_MINER_BATCH),
        paybackHours: (costValue(ship.costs) + ship.crew * crewValue + shipyardShare) / perHour,
        costs: next === 'ships' ? ship.costs : next === 'hangar' ? hangarCosts : shipyardCosts,
        next,
      },
    ];
  })
    .filter((option) => option.paybackHours <= horizon)
    .sort(
      (a, b) => a.paybackHours - b.paybackHours || a.spacecraftKey.localeCompare(b.spacecraftKey)
    );

  // Growing now beats waiting for the best ship: the next one in line that can be paid goes first.
  return (
    options.find((option) => canAfford(station, option.costs)) ??
    options.find((option) => canAcquireCosts(state, station, option.costs)) ??
    options[0] ??
    null
  );
}

/** What the station would buy next for its income; empty if nothing pays off. */
export const nextIncomeCosts = (
  state: GoalBotState,
  station: StationSnapshot,
  profile: BotProfile
): readonly ResourceCost[] => {
  // The very first miner needs no calculation: without one there is no income at all.
  if (minerCount(station) === 0) return requireSpacecraft('mole').costs;
  return bestMinerInvestment(state, station, profile)?.costs ?? [];
};
