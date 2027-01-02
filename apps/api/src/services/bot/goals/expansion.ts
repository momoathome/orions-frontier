import type { BotProfile } from '../../../lib/db/schema/bot-controllers.js';
import {
  dronePrice,
  MIN_COLONY_CARGO,
  requireSpacecraft,
  researchModifiers,
  SETTLER_KEY,
  VOYAGER_DRONE,
} from '@orions-frontier/game-config';
import { getDb } from '../../../lib/db/index.js';
import { calcDistance } from '../../../lib/travel.js';
import { WORLD_CONFIG } from '../../../lib/world-config.js';
import type { GoalBotState, StationSnapshot, GoalResult } from '../goal-state.js';
import type { GoalCandidate } from '../goal-driven-v1.js';
import { GOAL_CATEGORY } from '../goal-driven-v1.js';
import { listFreeSpawnSlots } from '../../map/index.js';
import { getFrontierTargets, getKnownSectors } from '../../missions/index.js';
import { SLOTS_KEPT_FREE } from '../placement.js';
import { PROFILE_PARAMS } from '../profiles.js';
import { stepStabilizeStation } from './economy.js';
import { nextIncomeCosts } from './investment.js';
import {
  asCosts,
  BASE_RESOURCES,
  canAcquireCosts,
  canAfford,
  costValue,
  hasInBuild,
  incomeValue,
  seeksMoreForeignContact,
  stationPace,
  stepTowardSpacecraft,
  waitForCosts,
} from './shared.js';
import { flightFuel } from './warp.js';

// ---------------------------------------------------------------------------
// Exploration & Colonization
// ---------------------------------------------------------------------------

export const droneCost = (state: GoalBotState) =>
  asCosts(dronePrice(state.dronePriceBaseAt, state.now).costs);

const hasDockedSettler = (station: StationSnapshot) =>
  station.fleets.some(
    (fleet) => fleet.spacecraftKey === SETTLER_KEY && fleet.amount - fleet.lockedAmount > 0
  );

/** What the station still pays for a colony: the settler first, then the least cargo. */
export function colonizationCost(station: StationSnapshot) {
  return hasDockedSettler(station)
    ? asCosts(MIN_COLONY_CARGO)
    : requireSpacecraft(SETTLER_KEY).costs;
}

export const canAffordColony = (station: StationSnapshot): boolean =>
  canAfford(station, colonizationCost(station));

/**
 * The free slot a colony would take in the sector, nearest the world center; undefined if only
 * those are left that bots keep free for players.
 */
async function freeSlotIn(sectorId: string) {
  const [row] = await listFreeSpawnSlots(getDb(), { sectorId, keepFree: SLOTS_KEPT_FREE }).limit(1);
  return row?.slot;
}

/**
 * Origin station for a sector goal: the station already flying there, the colony itself, else
 * the nearest station that can pay (a settler or the drone).
 */
export function expansionOrigin(
  state: GoalBotState,
  targetRef: string,
  goalType: string
): StationSnapshot | undefined {
  const [, x, y] = targetRef.split(':');
  const sectorX = Number(x);
  const sectorY = Number(y);
  if (!Number.isFinite(sectorX) || !Number.isFinite(sectorY)) return undefined;
  const colonizing = goalType === 'establish_colony';
  const activeMissionOrigin = state.ownStations.find((station) =>
    station.missions.some(
      (mission) =>
        mission.targetSectorX === sectorX &&
        mission.targetSectorY === sectorY &&
        mission.missionType === (colonizing ? 'colonization' : 'expedition')
    )
  );
  if (activeMissionOrigin) return activeMissionOrigin;
  const colony = state.ownStations.find(
    (station) => station.sectorX === sectorX && station.sectorY === sectorY
  );
  if (colonizing && colony) return colony;
  const ready = state.ownStations.filter((station) =>
    colonizing
      ? hasDockedSettler(station) || hasInBuild(station, SETTLER_KEY)
      : canAfford(station, droneCost(state))
  );
  const candidateStations = ready.length > 0 ? ready : [...state.ownStations];
  return candidateStations.sort((a, b) => {
    const distanceA = Math.hypot(a.sectorX - sectorX, a.sectorY - sectorY);
    const distanceB = Math.hypot(b.sectorX - sectorX, b.sectorY - sectorY);
    return distanceA - distanceB || a.id.localeCompare(b.id);
  })[0];
}

type KnownSector = Awaited<ReturnType<typeof getKnownSectors>>[number];
const freeSectorCache = new WeakMap<StationSnapshot, Promise<KnownSector | null>>();

/** Nearest known sector with a free slot and no own station, looked up once per snapshot. */
function nearestFreeSector(
  state: GoalBotState,
  station: StationSnapshot
): Promise<KnownSector | null> {
  const cached = freeSectorCache.get(station);
  if (cached) return cached;
  const lookup = (async () => {
    for (const sector of await getKnownSectors(state.userId, station.id)) {
      if (!sector.hasOwnStation && (await freeSlotIn(sector.id))) return sector;
    }
    return null;
  })();
  freeSectorCache.set(station, lookup);
  return lookup;
}

/** A drone may cost this many hours of income; its price doubles with every launch. */
const MAX_DRONE_INCOME_HOURS = 4;
/** Or this share of the stock, for a station that has plenty but mines little. */
const MAX_DRONE_STOCK_SHARE = 0.2;

/** `forMission` skips the check for a purpose: the beginner mission is one. */
export async function generateExploreSectorCandidate(
  state: GoalBotState,
  station: StationSnapshot,
  profile: BotProfile = 'industrialist',
  forMission = false
): Promise<GoalCandidate | null> {
  // Check if station already has an active expedition
  const hasActiveExpedition = station.missions.some(
    (mission) => mission.missionType === 'expedition' && mission.status === 'traveling'
  );
  if (hasActiveExpedition) return null;
  // Without Long-Range Survey the research goal carries the need.
  if (!researchModifiers(state.research.levels).canExplore) return null;

  // Snapshot checks first: the frontier lookup costs database round trips per station.
  const affordable = canAfford(station, droneCost(state));
  // A raised price falls by itself, so bots save up only for the base price.
  const raised = dronePrice(state.dronePriceBaseAt, state.now).step > 0;
  if (!affordable && (raised || !canAcquireCosts(state, station, droneCost(state)))) return null;

  const contactSearch = seeksMoreForeignContact(state, profile);
  const developmentCosts = nextIncomeCosts(state, station, profile);
  const resourceSearch =
    developmentCosts.length > 0 &&
    !canAfford(station, developmentCosts) &&
    !canAcquireCosts(state, station, developmentCosts);
  if (!forMission) {
    const price = costValue(droneCost(state));
    const stock = costValue(asCosts(station.resources));
    if (
      price > incomeValue(state, station) * MAX_DRONE_INCOME_HOURS &&
      price > stock * MAX_DRONE_STOCK_SHARE
    ) {
      return null;
    }
    const lacksDeposit = BASE_RESOURCES.some(
      (key) => !state.visibleAsteroids.some((a) => (a.remainingByResource[key] ?? 0) > 0)
    );
    const seeksSlot =
      state.ownStations.length < researchModifiers(state.research.levels).stationLimit &&
      state.ownStations.length < stationPace(state) &&
      !(await nearestFreeSector(state, station));
    // A pioneer looks around for its own sake, but only at the base price.
    const curious = profile === 'pioneer' && !raised;
    if (!contactSearch && !resourceSearch && !lacksDeposit && !seeksSlot && !curious) return null;
  }

  const nearest = (await getFrontierTargets(state.userId, station.id)).targets[0];
  if (!nearest) return null;

  // Base need depends on distance — closer is better
  const maxDist = 100_000;
  const baseNeed = Math.min(
    100,
    Math.round(50 * Math.max(0.1, 1 - nearest.distance / maxDist)) +
      (contactSearch ? 35 : 0) +
      (resourceSearch ? 25 : 0)
  );

  return {
    goalType: 'explore_sector',
    category: GOAL_CATEGORY.explore_sector,
    targetRef: `sector:${nearest.sectorX}:${nearest.sectorY}`,
    baseNeed,
    opportunity: 20 + (contactSearch ? 35 : 0) + (resourceSearch ? 25 : 0),
    longTermValue: 60 + (contactSearch ? 20 : 0) + (resourceSearch ? 10 : 0),
    commitment: 0,
    cost: affordable ? 15 : 30,
    risk: 10,
    blockers: affordable ? 0 : 15,
  };
}

export async function generateEstablishColonyCandidate(
  state: GoalBotState,
  station: StationSnapshot,
  profile: BotProfile = 'industrialist'
): Promise<GoalCandidate | null> {
  // Check if station already has an active colonization
  const hasActiveColony = station.missions.some(
    (m) => m.missionType === 'colonization' && m.status === 'traveling'
  );
  if (hasActiveColony) return null;
  const colonizations = state.ownStations
    .flatMap((own) => own.missions)
    .filter((m) => m.missionType === 'colonization' && m.status === 'traveling').length;
  if (
    state.ownStations.length + colonizations >=
    Math.min(researchModifiers(state.research.levels).stationLimit, stationPace(state))
  ) {
    return null;
  }

  // The settler first, then the least cargo; both must be within reach.
  const affordable = canAffordColony(station);
  if (!affordable && !canAcquireCosts(state, station, colonizationCost(station))) return null;
  const hasSettler = hasDockedSettler(station);

  // Snapshot checks first: the sector lookup costs database round trips per station.
  const nearest = await nearestFreeSector(state, station);
  if (!nearest) return null;

  const maxDist = 100_000;
  const contactSearch = seeksMoreForeignContact(state, profile);
  const baseNeed = Math.min(
    100,
    Math.round(
      (affordable ? 60 : 40) *
        Math.max(0.1, 1 - nearest.distance / maxDist) *
        PROFILE_PARAMS[profile].colonizationFactor
    ) + (contactSearch ? 30 : 0)
  );

  return {
    goalType: 'establish_colony',
    category: GOAL_CATEGORY.establish_colony,
    targetRef: `sector:${nearest.sectorX}:${nearest.sectorY}`,
    baseNeed,
    opportunity: (hasSettler ? 20 : 5) + (contactSearch ? 25 : 0),
    longTermValue: 70 + (contactSearch ? 15 : 0),
    commitment: 0,
    cost: affordable ? 20 : 40,
    risk: 15,
    blockers: affordable ? (hasSettler ? 0 : 15) : 40,
  };
}

export async function stepExploreSector(
  _state: GoalBotState,
  station: StationSnapshot,
  targetRef: string,
  _profile: BotProfile
): Promise<GoalResult> {
  const parts = targetRef.split(':');
  const sectorX = Number(parts[1]);
  const sectorY = Number(parts[2]);
  if (isNaN(sectorX) || isNaN(sectorY)) {
    return {
      type: 'blocked',
      reason: `Invalid sector target: ${targetRef}`,
    };
  }

  // Check if already traveling there
  const existing = _state.ownStations.some((candidate) =>
    candidate.missions.some(
      (mission) =>
        mission.missionType === 'expedition' &&
        mission.status === 'traveling' &&
        mission.targetSectorX === sectorX &&
        mission.targetSectorY === sectorY
    )
  );
  if (existing) {
    return {
      type: 'waiting',
      reason: `Expedition to sector ${sectorX}:${sectorY} underway`,
    };
  }

  const knownSectors = await getKnownSectors(_state.userId, station.id);
  if (knownSectors.some((known) => known.sectorX === sectorX && known.sectorY === sectorY)) {
    return {
      type: 'complete',
      goalType: 'explore_sector',
      targetRef,
      reason: `Sector ${sectorX}:${sectorY} explored`,
    };
  }

  if (!canAfford(station, droneCost(_state))) {
    return waitForCosts(
      _state,
      station,
      droneCost(_state),
      `Saving resources for a drone to sector ${sectorX}:${sectorY}`,
      `Drone resources for sector ${sectorX}:${sectorY} are not reachable`
    );
  }

  return {
    type: 'success',
    intent: {
      type: 'start_expedition',
      stationId: station.id,
      sectorX,
      sectorY,
      warpFuel: flightFuel(_state, station, {
        distance: calcDistance(station, {
          x: sectorX * WORLD_CONFIG.SECTOR.WIDTH,
          y: sectorY * WORLD_CONFIG.SECTOR.HEIGHT,
        }),
        speed: VOYAGER_DRONE.speed,
        // The crewless drone warps like one crew place.
        crew: 1,
        legs: 1,
        alsoSpent: droneCost(_state).find((cost) => cost.resourceKey === 'hydrogenium')?.amount,
      }),
    },
    reason: `Launching expedition to sector ${sectorX}:${sectorY}`,
  };
}

export async function stepEstablishColony(
  _state: GoalBotState,
  station: StationSnapshot,
  targetRef: string,
  _profile: BotProfile
): Promise<GoalResult> {
  const parts = targetRef.split(':');
  const sectorX = Number(parts[1]);
  const sectorY = Number(parts[2]);
  if (isNaN(sectorX) || isNaN(sectorY)) {
    return {
      type: 'blocked',
      reason: `Invalid colony target: ${targetRef}`,
    };
  }

  const colony = _state.ownStations.find(
    (candidate) => candidate.sectorX === sectorX && candidate.sectorY === sectorY
  );
  if (colony) {
    const stabilization = await stepStabilizeStation(_state, colony, _profile);
    if (stabilization.type === 'complete') {
      return {
        type: 'complete',
        goalType: 'establish_colony',
        targetRef,
        reason: `Colony ${colony.name} at ${sectorX}:${sectorY} is self-sustaining`,
      };
    }
    return stabilization;
  }

  // Check if already colonizing to this specific sector
  const existing = _state.ownStations.some((candidate) =>
    candidate.missions.some(
      (mission) =>
        mission.missionType === 'colonization' &&
        mission.status === 'traveling' &&
        mission.targetSectorX === sectorX &&
        mission.targetSectorY === sectorY
    )
  );
  if (existing) {
    return {
      type: 'waiting',
      reason: `Colony ship to sector ${sectorX}:${sectorY} underway`,
    };
  }

  if (!hasDockedSettler(station)) {
    return stepTowardSpacecraft(_state, station, SETTLER_KEY, `a colony at ${sectorX}:${sectorY}`);
  }
  if (!canAffordColony(station)) {
    return waitForCosts(
      _state,
      station,
      colonizationCost(station),
      `Saving cargo for colony at sector ${sectorX}:${sectorY}`,
      `Colony cargo for sector ${sectorX}:${sectorY} is not reachable`
    );
  }
  const target = (await getKnownSectors(_state.userId, station.id)).find(
    (sector) => sector.sectorX === sectorX && sector.sectorY === sectorY
  );
  const slot = target && (await freeSlotIn(target.id));
  if (!slot) {
    return { type: 'blocked', reason: `No free slot left in sector ${sectorX}:${sectorY}` };
  }

  const settler = requireSpacecraft(SETTLER_KEY);
  return {
    type: 'success',
    intent: {
      type: 'start_colonization',
      stationId: station.id,
      slotId: slot.id,
      // known-limit: bots always load the least cargo; tune once playtests show starving colonies.
      cargo: { ...MIN_COLONY_CARGO },
      name: colonyName(_state.ownStations),
      warpFuel: flightFuel(_state, station, {
        distance: calcDistance(station, slot),
        speed: settler.speed,
        crew: settler.crew,
        legs: 1,
        alsoSpent: MIN_COLONY_CARGO.hydrogenium,
      }),
    },
    reason: `Founding colony at sector ${sectorX}:${sectorY}`,
  };
}

const ROMAN: [string, number][] = [
  ['X', 10],
  ['IX', 9],
  ['V', 5],
  ['IV', 4],
  ['I', 1],
];

/**
 * A bot's stations carry its callsign: "Pulsar-53", then "Pulsar-53 II", "Pulsar-53 III".
 * known-limit: numbers count standing stations, so a lost colony's numeral is reused; fine until
 * station names must be unique.
 */
export function colonyName(ownStations: { name: string }[]): string {
  const callsign = ownStations[0]?.name.split(' ')[0] ?? 'Outpost';
  let rest = ownStations.length + 1;
  let numeral = '';
  for (const [letter, value] of ROMAN) {
    for (; rest >= value; rest -= value) numeral += letter;
  }
  return `${callsign} ${numeral}`;
}
