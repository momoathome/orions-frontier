import type { BotProfile } from '../../../lib/db/schema/bot-controllers.js';
import {
  canMineAsteroid,
  getSpacecraft,
  discountedBuildingUpgradeCost,
  getBuilding,
  calculateCrewCapacity,
  calculateCrewUsage,
  requireSpacecraft,
  requirementBlockers,
  researchModifiers,
} from '@orions-frontier/game-config';
import {
  entriesOf,
  resourceKeys,
  type BuildingKey,
  type BuildingLevels,
  type ResourceKey,
  type ResourceMap,
  type SpacecraftRole,
} from '@orions-frontier/shared';
import type { GoalBotState, StationSnapshot, GoalResult, ResourceCost } from '../goal-state.js';
import { BOT_RESOURCE_PREFERENCE_WEIGHTS, STRENGTH_PARAMS } from '../profiles.js';
import { miningFuel, miningRate, spareFuel, warpPays, type FuelBudget } from './warp.js';

export type { ResourceCost } from '../goal-state.js';
export { BOT_RESOURCE_PREFERENCE_WEIGHTS } from '../profiles.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export const hasInBuild = (station: StationSnapshot, key: string): boolean =>
  station.builds.some((b) => b.spacecraftKey === key);

export function pickAvailableMinerKey(
  station: StationSnapshot,
  role: SpacecraftRole = 'miner'
): string | null {
  return (
    station.fleets
      .filter((fleet) => {
        const definition = getSpacecraft(fleet.spacecraftKey);
        return definition?.role === role && fleet.amount - fleet.lockedAmount > 0;
      })
      .sort((left, right) => {
        const leftDefinition = getSpacecraft(left.spacecraftKey);
        const rightDefinition = getSpacecraft(right.spacecraftKey);
        return (
          (rightDefinition?.miningRate ?? 0) - (leftDefinition?.miningRate ?? 0) ||
          left.spacecraftKey.localeCompare(right.spacecraftKey)
        );
      })[0]?.spacecraftKey ?? null
  );
}

export const hasMinerInBuild = (station: StationSnapshot): boolean =>
  station.builds.some((build) => getSpacecraft(build.spacecraftKey)?.role === 'miner');

export const minerCount = (station: StationSnapshot): number =>
  station.fleets
    .filter((fleet) => getSpacecraft(fleet.spacecraftKey)?.role === 'miner')
    .reduce((sum, fleet) => sum + fleet.amount, 0);

/**
 * A station without a miner, docked or in the shipyard, has no income and nothing can be shipped
 * to it: it spends only on its first miner, or a new colony loses its cargo for good.
 */
export const hasMinerSupply = (station: StationSnapshot): boolean =>
  minerCount(station) > 0 || hasMinerInBuild(station);

export const getHangarLevel = (station: StationSnapshot): number => {
  const b = station.buildings.find((bld) => bld.buildingKey === 'hangar');
  return b?.level ?? 0;
};

export const stationBuildingLevels = (station: StationSnapshot): BuildingLevels =>
  Object.fromEntries(station.buildings.map((building) => [building.buildingKey, building.level]));

export const isUpgrading = (station: StationSnapshot, key: string): boolean => {
  const b = station.buildings.find((bld) => bld.buildingKey === key);
  return b?.upgradeEndsAt !== null && b?.upgradeEndsAt !== undefined;
};

export const hasActiveMining = (station: StationSnapshot): boolean =>
  station.miningAssignments.some((assignment) => assignment.assignedAmount > 0);

export const hasVisibleAsteroids = (_state: GoalBotState): boolean =>
  _state.visibleAsteroids.some((a) => a.remainingAmount > 0);

export const costValue = (costs: readonly ResourceCost[]): number =>
  costs.reduce(
    (sum, cost) => sum + cost.amount * BOT_RESOURCE_PREFERENCE_WEIGHTS[cost.resourceKey],
    0
  );

export const BASE_RESOURCES: readonly ResourceKey[] = ['carbon', 'titanium', 'hydrogenium'];
const BASE_STARVED_SHARE = 0.25;
/** Kyber and Astatine are needed in small amounts, so a smaller stock is enough. */
const RARE_STARVED_SHARE = 0.1;
/** With fewer miners a rare resource would cost too much of the base income. */
const MINERS_FOR_RARE = 4;

/** A resource this low is worth moving a busy miner onto. */
export const isStarved = (station: StationSnapshot, resourceKey: ResourceKey): boolean => {
  const base = BASE_RESOURCES.includes(resourceKey);
  if (!base && minerCount(station) < MINERS_FOR_RARE) return false;
  const share = base ? BASE_STARVED_SHARE : RARE_STARVED_SHARE;
  return (station.resources[resourceKey] ?? 0) < station.storageCapacity * share;
};

/**
 * The scarcest starved resource that a visible asteroid holds and no unrecalled miner supplies,
 * base resources first; free miners go there first and a busy one is recalled for it.
 */
export function starvedResource(state: GoalBotState, station: StationSnapshot): ResourceKey | null {
  const supplied = new Set(
    station.miningAssignments
      .filter((assignment) => assignment.assignedAmount > assignment.recallRequestedAmount)
      .flatMap((assignment) =>
        entriesOf(
          state.visibleAsteroids.find((asteroid) => asteroid.id === assignment.asteroidId)
            ?.remainingByResource ?? {}
        )
          .filter(([, amount]) => amount > 0)
          .map(([resourceKey]) => resourceKey)
      )
  );
  return (
    resourceKeys
      .filter(
        (resourceKey) =>
          isStarved(station, resourceKey) &&
          !supplied.has(resourceKey) &&
          state.visibleAsteroids.some(
            (asteroid) => (asteroid.remainingByResource[resourceKey] ?? 0) > 0
          )
      )
      .sort(
        (left, right) =>
          Number(BASE_RESOURCES.includes(right)) - Number(BASE_RESOURCES.includes(left)) ||
          (station.resources[left] ?? 0) - (station.resources[right] ?? 0) ||
          left.localeCompare(right)
      )[0] ?? null
  );
}

export function canAcquireCosts(
  state: GoalBotState,
  station: StationSnapshot,
  costs: readonly ResourceCost[]
): boolean {
  const canRedirectMiner = pickAvailableMinerKey(station) !== null || hasMinerInBuild(station);
  return costs
    .filter((cost) => (station.resources[cost.resourceKey] ?? 0) < cost.amount)
    .every((cost) => {
      // Urgent maintenance recalls a busy miner for a starved resource (see starvedResource).
      const canRecallMiner = isStarved(station, cost.resourceKey) && hasActiveMining(station);
      if (cost.amount > station.storageCapacity) return false;
      const resourceKey = cost.resourceKey;
      const hasVisibleDeposit = state.visibleAsteroids.some(
        (asteroid) => (asteroid.remainingByResource[resourceKey] ?? 0) > 0
      );
      const hasAssignedSupply = station.miningAssignments.some((assignment) => {
        const asteroid = state.visibleAsteroids.find(
          (candidate) => candidate.id === assignment.asteroidId
        );
        return (
          assignment.assignedAmount > 0 && (asteroid?.remainingByResource[resourceKey] ?? 0) > 0
        );
      });
      return hasVisibleDeposit && (canRedirectMiner || canRecallMiner || hasAssignedSupply);
    });
}

/**
 * A scanner upgrade only helps when a missing resource is one the account can see at all and no
 * visible asteroid holds it yet; Kyber and Astatine stay hidden until their research.
 */
export function scannerCouldFindCosts(
  state: GoalBotState,
  station: StationSnapshot,
  costs: readonly ResourceCost[]
): boolean {
  const { visibleResources } = researchModifiers(state.research.levels);
  return costs.some(
    (cost) =>
      (station.resources[cost.resourceKey] ?? 0) < cost.amount &&
      cost.amount <= station.storageCapacity &&
      visibleResources.includes(cost.resourceKey) &&
      !state.visibleAsteroids.some(
        (asteroid) => (asteroid.remainingByResource[cost.resourceKey] ?? 0) > 0
      )
  );
}

export function waitForCosts(
  state: GoalBotState,
  station: StationSnapshot,
  costs: readonly ResourceCost[],
  savingReason: string,
  blockedReason: string
): GoalResult {
  return canAcquireCosts(state, station, costs)
    ? { type: 'saving', reason: savingReason, costs }
    : { type: 'blocked', reason: blockedReason };
}

/**
 * Resources per hour the running mining assignments bring home, less the Hydrogenium burnt at
 * warp; what the storage refuses counts 0. With `modifiers` that add Warp Drive, the groups warp
 * that it pays for, as far as the mined Hydrogenium goes.
 */
export function incomePerHour(
  state: GoalBotState,
  station: StationSnapshot,
  modifiers = stationModifiers(station)
): ResourceMap {
  const income: ResourceMap = {};
  const add = (key: ResourceKey, amount: number) => {
    income[key] = (income[key] ?? 0) + amount;
  };
  const groups = station.miningAssignments.flatMap((assignment) => {
    const asteroid = state.visibleAsteroids.find((a) => a.id === assignment.asteroidId);
    if (!asteroid || !getSpacecraft(assignment.spacecraftKey) || asteroid.remainingAmount <= 0) {
      return [];
    }
    const rate = (warp: boolean) => {
      const { delivery, fuel } = miningRate(
        station,
        asteroid,
        assignment.spacecraftKey,
        warp,
        modifiers
      );
      return {
        delivery: delivery * assignment.assignedAmount * modifiers.yield,
        fuel: fuel * assignment.assignedAmount,
      };
    };
    return [{ assignment, asteroid, rate }];
  });
  const mine = (asteroid: (typeof groups)[number]['asteroid'], delivery: number) => {
    for (const [key, amount] of entriesOf(asteroid.remainingByResource)) {
      if ((station.resources[key] ?? 0) >= station.storageCapacity) continue;
      add(key, delivery * (amount / asteroid.remainingAmount));
    }
  };
  for (const { assignment, asteroid, rate } of groups) {
    const { delivery, fuel } = rate(assignment.warp ?? false);
    mine(asteroid, delivery);
    if (fuel > 0) add('hydrogenium', -fuel);
  }
  if (modifiers.warpDrive && !stationModifiers(station).warpDrive) {
    for (const { assignment, asteroid, rate } of groups) {
      const { delivery, fuel } = rate(true);
      if (fuel > (income.hydrogenium ?? 0)) continue;
      if (!warpPays(station, asteroid, assignment.spacecraftKey, modifiers)) continue;
      mine(asteroid, delivery - rate(false).delivery);
      add('hydrogenium', -fuel);
    }
  }
  return income;
}

/** What the station may burn for warped mining. */
export const fuelBudget = (state: GoalBotState, station: StationSnapshot): FuelBudget => {
  const spare = spareFuel(state, station);
  return { spare, perHour: spare > 0 ? (incomePerHour(state, station).hydrogenium ?? 0) : 0 };
};

export const asCosts = (map: ResourceMap): ResourceCost[] =>
  entriesOf(map).map(([resourceKey, amount]) => ({ resourceKey, amount }));

/** Weighted value of an hour of mining. */
export const incomeValue = (
  state: GoalBotState,
  station: StationSnapshot,
  modifiers = stationModifiers(station)
): number => costValue(asCosts(incomePerHour(state, station, modifiers)));

/** Hours until the running income covers the costs; Infinity if it never does. */
export function hoursUntilAffordable(
  state: GoalBotState,
  station: StationSnapshot,
  costs: readonly ResourceCost[]
): number {
  const income = incomePerHour(state, station);
  return Math.max(
    0,
    ...costs.map(({ resourceKey, amount }) => {
      const missing = amount - (station.resources[resourceKey] ?? 0);
      if (missing <= 0) return 0;
      // Groups at warp may burn more Hydrogenium than comes in.
      const perHour = Math.max(0, income[resourceKey] ?? 0);
      return amount > station.storageCapacity ? Infinity : missing / perHour;
    })
  );
}

export function assignMinerTowardCosts(
  state: GoalBotState,
  station: StationSnapshot,
  costs: readonly ResourceCost[],
  purpose: string
): Extract<GoalResult, { type: 'success' }> | null {
  const missingCosts = costs.filter(
    (cost) => (station.resources[cost.resourceKey] ?? 0) < cost.amount
  );
  if (missingCosts.some((cost) => cost.amount > station.storageCapacity)) return null;
  const missing = new Set(missingCosts.map((cost) => cost.resourceKey));
  if (missing.size === 0) return null;
  const minerKey = pickAvailableMinerKey(station);
  if (!minerKey) return null;
  const usefulAsteroids = state.visibleAsteroids.filter((asteroid) =>
    entriesOf(asteroid.remainingByResource).some(
      ([resourceKey, amount]) =>
        missing.has(resourceKey) &&
        amount > 0 &&
        (station.resources[resourceKey] ?? 0) < station.storageCapacity
    )
  );
  if (usefulAsteroids.length === 0) return null;
  return sendMiners(
    { ...state, visibleAsteroids: usefulAsteroids },
    station,
    minerKey,
    `resource supply for ${purpose}`
  );
}

export function storageFillRatio(station: StationSnapshot): number {
  if (station.storageCapacity <= 0) return 1;
  return Math.max(
    0,
    ...Object.values(station.resources).map((amount) => amount / station.storageCapacity)
  );
}

export function buildingCanUpgrade(station: StationSnapshot, key: BuildingKey): boolean {
  const level = station.buildings.find((building) => building.buildingKey === key)?.level ?? 0;
  return level < getBuilding(key).maxLevel;
}

export function initialStationId(state: GoalBotState): string | null {
  return (
    [...state.ownStations].sort(
      (left, right) =>
        left.createdAt.getTime() - right.createdAt.getTime() || left.id.localeCompare(right.id)
    )[0]?.id ?? null
  );
}

/** Stations the strength of the bot allows at its age; the research limit applies as well. */
export function stationPace(state: GoalBotState): number {
  const { hoursPerColony } = STRENGTH_PARAMS[state.strength];
  if (hoursPerColony === 0) return Infinity;
  const founded = Math.min(...state.ownStations.map((station) => station.createdAt.getTime()));
  return 1 + Math.floor((state.now.getTime() - founded) / (hoursPerColony * 3_600_000));
}

export function seeksMoreForeignContact(state: GoalBotState, profile: BotProfile): boolean {
  return (
    profile === 'warlord' &&
    !state.visibleStations.some((visible) => !visible.isOwn && visible.ownerType === 'bot') &&
    state.completedExpeditions < state.ownStations.length * 2
  );
}

export function prioritizeStationsForStabilization(state: GoalBotState): StationSnapshot[] {
  const firstStationId = initialStationId(state);
  return [...state.ownStations].sort((left, right) => {
    const leftUnstable = !hasActiveMining(left) || !hasStorageHeadroom(state, left);
    const rightUnstable = !hasActiveMining(right) || !hasStorageHeadroom(state, right);
    const leftUnstableColony = left.id !== firstStationId && leftUnstable;
    const rightUnstableColony = right.id !== firstStationId && rightUnstable;
    if (leftUnstableColony !== rightUnstableColony) return leftUnstableColony ? -1 : 1;
    if (leftUnstable !== rightUnstable) return leftUnstable ? -1 : 1;
    return left.id.localeCompare(right.id);
  });
}

/** Buildings and defense upgrades share the station's construction slots. */
export const hasFreeBuildSlot = (station: StationSnapshot): boolean =>
  [...station.buildings, ...station.defense].filter((row) => row.upgradeEndsAt).length <
  stationModifiers(station).buildSlots;

/** Check if a station can afford a set of costs given its current resources. */
export const canAfford = (station: StationSnapshot, costs: readonly ResourceCost[]): boolean =>
  costs.every((c) => (station.resources[c.resourceKey] ?? 0) >= c.amount);

/** The same research multipliers the services apply to the owner's stations. */
export const stationModifiers = (station: StationSnapshot) => researchModifiers(station.research);

export function effectiveCargo(station: StationSnapshot, baseCargo: number): number {
  return baseCargo * stationModifiers(station).cargo;
}

export function travelFactor(station: StationSnapshot): number {
  return 1 / stationModifiers(station).speed;
}

export const buildingUpgradeCost = (station: StationSnapshot, buildingKey: BuildingKey) => {
  const level =
    station.buildings.find((building) => building.buildingKey === buildingKey)?.level ?? 0;
  return discountedBuildingUpgradeCost(
    buildingKey,
    level + 1,
    stationModifiers(station).buildingCost
  );
};

export const hasStorageHeadroom = (state: GoalBotState, station: StationSnapshot): boolean => {
  if (station.storageCapacity <= 0) return false;
  const assignedResources = station.miningAssignments.flatMap((assignment) => {
    const asteroid = state.visibleAsteroids.find(
      (candidate) => candidate.id === assignment.asteroidId
    );
    return asteroid ? entriesOf(asteroid.remainingByResource).map(([key]) => key) : [];
  });
  const relevantResources =
    assignedResources.length > 0
      ? [...new Set(assignedResources)]
      : entriesOf(station.resources).map(([key]) => key);
  return relevantResources.some(
    (resourceKey) => (station.resources[resourceKey] ?? 0) < station.storageCapacity
  );
};

/** Share of an asteroid's yield that is of resources already at the station's storage cap. */
export function discardedYieldShare(
  station: StationSnapshot,
  asteroid: GoalBotState['visibleAsteroids'][number]
): number {
  const resources = entriesOf(asteroid.remainingByResource).filter(([, amount]) => amount > 0);
  const total = resources.reduce((sum, [, amount]) => sum + amount, 0);
  const full = resources
    .filter(([resourceKey]) => (station.resources[resourceKey] ?? 0) >= station.storageCapacity)
    .reduce((sum, [, amount]) => sum + amount, 0);
  return total > 0 ? full / total : 0;
}

// ---------------------------------------------------------------------------
// Asteroid selection
// ---------------------------------------------------------------------------

/** 0.25 for a yield the station has plenty of, up to 2 for one it is starved of. */
function scarcity(
  station: StationSnapshot,
  asteroid: GoalBotState['visibleAsteroids'][number]
): number {
  return entriesOf(asteroid.remainingByResource).reduce((sum, [key, amount]) => {
    const fill = Math.min(1, (station.resources[key] ?? 0) / station.storageCapacity);
    const need = isStarved(station, key) ? 2 : 0.25 + 0.75 * (1 - fill);
    return sum + (amount / asteroid.remainingAmount) * need;
  }, 0);
}

/** A group is no larger than what its deposit feeds for this long. */
const GROUP_DEPOSIT_HOURS = 6;
/** An overcrowded deposit still counts a little, for when nothing else is in sight. */
const MIN_DEPOSIT_ROOM = 0.1;

/** How many more ships of this type a deposit feeds for a while, next to the owner's other miners. */
function depositRoom(
  state: GoalBotState,
  asteroid: GoalBotState['visibleAsteroids'][number],
  spacecraftKey: string,
  deliveryPerShip: number
): number {
  const cargo = requireSpacecraft(spacecraftKey).cargo;
  const working = state.ownStations
    .flatMap((own) => own.miningAssignments)
    .filter((assignment) => assignment.asteroidId === asteroid.id)
    .reduce(
      (sum, { assignedAmount, spacecraftKey: key }) =>
        sum + (assignedAmount * (getSpacecraft(key)?.cargo ?? 0)) / cargo,
      0
    );
  return asteroid.remainingAmount / (deliveryPerShip * GROUP_DEPOSIT_HOURS) - working;
}

/**
 * The deposit that brings a group of `wanted` ships the most. One that feeds only a few of them
 * counts for those few, so a large fleet is not scattered ship by ship over small rocks.
 */
export function selectBestAsteroid(
  state: GoalBotState,
  station: StationSnapshot,
  spacecraftKey: string,
  wanted = 1
): GoalBotState['visibleAsteroids'][number] | null {
  const spacecraft = getSpacecraft(spacecraftKey);
  if (!spacecraft) return null;

  const budget = fuelBudget(state, station);
  const candidates = state.visibleAsteroids
    .filter((a) => a.remainingAmount > 0 && canMineAsteroid(spacecraftKey, a.size, a.kind))
    .map((a) => {
      const storageFit = 1 - discardedYieldShare(station, a);
      const warp = miningFuel(state, station, a, spacecraftKey, wanted, budget) !== undefined;
      const { delivery, fuel } = miningRate(station, a, spacecraftKey, warp);
      const room = depositRoom(state, a, spacecraftKey, delivery);
      const ships = Math.min(wanted, Math.max(MIN_DEPOSIT_ROOM, room));
      return {
        asteroid: a,
        score: (delivery - fuel) * ships * storageFit * scarcity(station, a),
        storageFit,
      };
    })
    .filter((candidate) => candidate.storageFit > 0)
    .sort((a, b) => b.score - a.score || a.asteroid.id.localeCompare(b.asteroid.id));

  const starved = starvedResource(state, station);
  const supplying = starved
    ? candidates.find(({ asteroid }) => (asteroid.remainingByResource[starved] ?? 0) > 0)
    : undefined;
  // Next a base resource no miner mines yet, as the beginner mission "spread miners" asks.
  const mined = new Set(
    station.miningAssignments.map((assignment) =>
      primaryResource(state.visibleAsteroids.find((a) => a.id === assignment.asteroidId))
    )
  );
  const spreading = candidates.find(({ asteroid }) => {
    const primary = primaryResource(asteroid);
    return primary !== null && BASE_RESOURCES.includes(primary) && !mined.has(primary);
  });
  return (supplying ?? spreading ?? candidates[0])?.asteroid ?? null;
}

/** Finished miners wait for the rest of their order until this share of the fleet is ready. */
const MIN_GROUP_SHARE = 0.1;

/** More miners stand idle than a fresh order explains: the deposits in reach are taken. */
export const hasIdleMiners = (station: StationSnapshot): boolean => {
  const miners = station.fleets.filter(
    (fleet) => getSpacecraft(fleet.spacecraftKey)?.role === 'miner'
  );
  const total = miners.reduce((sum, fleet) => sum + fleet.amount, 0);
  const free = miners.reduce((sum, fleet) => sum + fleet.amount - fleet.lockedAmount, 0);
  return free > Math.max(1, total * MIN_GROUP_SHARE);
};

/**
 * Sends the free miners of one type to the best deposit: no more than it feeds for a while, and
 * at most a third of all miners at once, so that the three base resources are covered.
 */
export function sendMiners(
  state: GoalBotState,
  station: StationSnapshot,
  spacecraftKey: string,
  purpose: string
): Extract<GoalResult, { type: 'success' }> | null {
  const fleet = station.fleets.find((entry) => entry.spacecraftKey === spacecraftKey);
  const total = fleet?.amount ?? 0;
  const free = total - (fleet?.lockedAmount ?? 0);
  if (free <= 0) return null;
  const moreComing = station.builds.some((build) => build.spacecraftKey === spacecraftKey);
  if (moreComing && free < Math.floor(total * MIN_GROUP_SHARE)) return null;
  const wanted = Math.min(free, Math.ceil(total / 3));
  const asteroid = selectBestAsteroid(state, station, spacecraftKey, wanted);
  if (!asteroid) return null;
  const budget = fuelBudget(state, station);
  const fuelFor = (ships: number) =>
    miningFuel(state, station, asteroid, spacecraftKey, ships, budget);
  const perShip = miningRate(
    station,
    asteroid,
    spacecraftKey,
    fuelFor(wanted) !== undefined
  ).delivery;
  const room = Math.floor(depositRoom(state, asteroid, spacecraftKey, perShip));
  const amount = Math.max(1, Math.min(wanted, room));
  return {
    type: 'success',
    intent: {
      type: 'assign_miner',
      stationId: station.id,
      asteroidId: asteroid.id,
      spacecraftKey,
      amount,
      warpFuel: fuelFor(amount),
    },
    reason: `Sending ${amount}x ${spacecraftKey} from ${station.name} to asteroid ${asteroid.id}: ${purpose}`,
  };
}

/**
 * A group that mines without warp though it would pay, as warp is chosen at departure: recalled
 * and sent out again it warps. Only a group that docks before the bot leaves, or it would wait.
 */
export function unwarpedGroup(
  state: GoalBotState,
  station: StationSnapshot
): StationSnapshot['miningAssignments'][number] | undefined {
  const leavesAt = state.visitEndsAt?.getTime() ?? 0;
  const budget = fuelBudget(state, station);
  if (budget.spare <= 0) return undefined;
  return station.miningAssignments.find((assignment) => {
    if (assignment.warp || assignment.assignedAmount <= 0) return false;
    const asteroid = state.visibleAsteroids.find((a) => a.id === assignment.asteroidId);
    const docksInTime = station.trips.some(
      (trip) =>
        trip.assignmentId === assignment.id &&
        trip.purpose === 'mining_return' &&
        trip.arrivesAt.getTime() < leavesAt
    );
    return (
      docksInTime &&
      asteroid !== undefined &&
      asteroid.remainingAmount > 0 &&
      miningFuel(
        state,
        station,
        asteroid,
        assignment.spacecraftKey,
        assignment.assignedAmount,
        budget
      ) !== undefined
    );
  });
}

/** The resource an asteroid holds most of, as the beginner missions count it. */
export const primaryResource = (asteroid?: {
  remainingByResource: ResourceMap;
}): ResourceKey | null =>
  entriesOf(asteroid?.remainingByResource ?? {}).reduce<[ResourceKey, number] | null>(
    (best, entry) => (entry[1] > 0 && (!best || entry[1] > best[1]) ? entry : best),
    null
  )?.[0] ?? null;

/** Check hangar crew capacity remaining at a station. */
export function freeCrewCapacity(station: StationSnapshot): number {
  return (
    calculateCrewCapacity(getHangarLevel(station), stationModifiers(station).crew) -
    calculateCrewUsage(station.fleets) -
    calculateCrewUsage(station.builds)
  );
}

// ---------------------------------------------------------------------------
// Acquisition steps
// ---------------------------------------------------------------------------

/** Next step toward one more level of a building: wait, upgrade, send a miner or save. */
export function stepTowardBuildingLevel(
  state: GoalBotState,
  station: StationSnapshot,
  key: BuildingKey,
  purpose: string
): GoalResult {
  const name = getBuilding(key).name;
  if (isUpgrading(station, key)) {
    return { type: 'waiting', reason: `Waiting for ${name} for ${purpose} at ${station.name}` };
  }
  if (!buildingCanUpgrade(station, key)) {
    return {
      type: 'blocked',
      reason: `${name} at ${station.name} is at its maximum level, ${purpose} cannot proceed`,
    };
  }
  const costs = buildingUpgradeCost(station, key);
  // A bill larger than the storage needs a bigger Warehouse first; saving alone never gets there.
  if (
    key !== 'warehouse' &&
    costs.some((cost) => cost.amount > station.storageCapacity) &&
    buildingCanUpgrade(station, 'warehouse')
  ) {
    return stepTowardBuildingLevel(state, station, 'warehouse', `the ${name} bill`);
  }
  if (canAfford(station, costs)) {
    return {
      type: 'success',
      intent: { type: 'upgrade_building', stationId: station.id, buildingKey: key },
      reason: `Upgrading ${name} at ${station.name} for ${purpose}`,
    };
  }
  return (
    assignMinerTowardCosts(state, station, costs, `${name} for ${purpose}`) ??
    waitForCosts(
      state,
      station,
      costs,
      `Saving for ${name} for ${purpose} at ${station.name}`,
      `${name} resources for ${purpose} are not reachable at ${station.name}`
    )
  );
}

/** As many of `wanted` ships as resources and crew allow. */
export function affordableAmount(
  station: StationSnapshot,
  ship: { crew: number; costs: readonly ResourceCost[] },
  wanted: number
): number {
  return Math.min(
    wanted,
    Math.floor(freeCrewCapacity(station) / ship.crew),
    ...ship.costs.map((cost) =>
      Math.floor((station.resources[cost.resourceKey] ?? 0) / cost.amount)
    )
  );
}

/** Next step toward one more spacecraft: wait, raise a required building or the Hangar, build. */
export function stepTowardSpacecraft(
  state: GoalBotState,
  station: StationSnapshot,
  key: string,
  purpose: string,
  wanted = 1
): GoalResult {
  const definition = requireSpacecraft(key);
  if (hasInBuild(station, key)) {
    return {
      type: 'waiting',
      reason: `Waiting for ${definition.name} construction at ${station.name}`,
    };
  }
  const blockers = requirementBlockers(
    definition.requirements,
    station.research,
    stationBuildingLevels(station)
  );
  for (const blocker of blockers) {
    if (blocker.type === 'building') {
      return stepTowardBuildingLevel(
        state,
        station,
        blocker.key,
        `${definition.name} for ${purpose}`
      );
    }
  }
  if (blockers.length > 0) {
    return { type: 'blocked', reason: `${definition.name} for ${purpose} needs research` };
  }
  if (freeCrewCapacity(station) < definition.crew) {
    return stepTowardBuildingLevel(
      state,
      station,
      'hangar',
      `${definition.name} crew for ${purpose}`
    );
  }
  if (canAfford(station, definition.costs)) {
    const amount = affordableAmount(station, definition, wanted);
    return {
      type: 'success',
      intent: { type: 'build_spacecraft', stationId: station.id, spacecraftKey: key, amount },
      reason: `Building ${amount}x ${definition.name} for ${purpose} at ${station.name}`,
    };
  }
  return (
    assignMinerTowardCosts(state, station, definition.costs, `${definition.name} for ${purpose}`) ??
    waitForCosts(
      state,
      station,
      definition.costs,
      `Saving for ${definition.name} for ${purpose} at ${station.name}`,
      `${definition.name} resources for ${purpose} are not reachable at ${station.name}`
    )
  );
}
