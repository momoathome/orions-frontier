import type { BotProfile } from '../../../lib/db/schema/bot-controllers.js';
import {
  canMineAsteroid,
  getSpacecraft,
  discountedBuildingUpgradeCost,
  getBuilding,
  calculateCrewCapacity,
  applyBuildingCostDiscount,
  calculateDefenseUpgradeCost,
  calculateCrewUsage,
  repairFactor,
  requireSpacecraft,
  requirementBlockers,
  researchModifiers,
} from '@orions-frontier/game-config';
import {
  entriesOf,
  type BuildingKey,
  type BuildingLevels,
  type CrewBuilding,
  type DefenseUpgradeKey,
  type ResourceKey,
  type ResourceMap,
  type SpacecraftRole,
} from '@orions-frontier/shared';
import { calculateMiningCycle } from '../../../lib/mining-cycle.js';
import { calcDistance } from '../../../lib/travel.js';
import type { GoalBotState, StationSnapshot, GoalResult } from '../goal-state.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const MINER_COST = getSpacecraft('mole')?.costs ?? [];
const TITAN_COST = getSpacecraft('titan')?.costs ?? [];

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

interface ResourceCost {
  resourceKey: ResourceKey;
  amount: number;
}

const BASE_RESOURCES: readonly ResourceKey[] = ['carbon', 'titanium', 'hydrogenium'];

/** A base resource below a quarter of storage is worth moving a busy miner onto. */
export const isStarved = (station: StationSnapshot, resourceKey: ResourceKey): boolean =>
  BASE_RESOURCES.includes(resourceKey) &&
  (station.resources[resourceKey] ?? 0) < station.storageCapacity * 0.25;

/**
 * The scarcest starved base resource that a visible asteroid holds and no unrecalled miner
 * supplies; free miners go there first and a busy one is recalled for it.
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
    BASE_RESOURCES.filter(
      (resourceKey) =>
        isStarved(station, resourceKey) &&
        !supplied.has(resourceKey) &&
        state.visibleAsteroids.some(
          (asteroid) => (asteroid.remainingByResource[resourceKey] ?? 0) > 0
        )
    ).sort(
      (left, right) =>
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
  const reachable = canAcquireCosts(state, station, costs);
  return {
    type: reachable ? 'saving' : 'blocked',
    reason: reachable ? savingReason : blockedReason,
  };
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
  const asteroid = selectBestAsteroid(
    { ...state, visibleAsteroids: usefulAsteroids },
    station,
    minerKey
  );
  if (!asteroid) return null;
  return {
    type: 'success',
    intent: {
      type: 'assign_miner',
      stationId: station.id,
      asteroidId: asteroid.id,
      spacecraftKey: minerKey,
      amount: 1,
    },
    reason: `Assigning ${minerKey} at ${station.name} to resource supply for ${purpose}`,
  };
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

export function nextIncomeCosts(station: StationSnapshot): readonly ResourceCost[] {
  const moleAmount = station.fleets.find((fleet) => fleet.spacecraftKey === 'mole')?.amount ?? 0;
  const moleInBuild = Number(hasInBuild(station, 'mole'));
  if (moleAmount + moleInBuild < 3) {
    if (freeCrewCapacity(station, 'dock') < (getSpacecraft('mole')?.crew ?? 0)) {
      return buildingUpgradeCost(station, 'dock');
    }
    return moleCost();
  }

  const hasTitan =
    (station.fleets.find((fleet) => fleet.spacecraftKey === 'titan')?.amount ?? 0) > 0 ||
    hasInBuild(station, 'titan');
  if (hasTitan) return [];
  if ((stationBuildingLevels(station).shipyard ?? 0) < 5) {
    return buildingUpgradeCost(station, 'shipyard');
  }
  if (freeCrewCapacity(station, 'dock') < (getSpacecraft('titan')?.crew ?? 0)) {
    return buildingUpgradeCost(station, 'dock');
  }
  return TITAN_COST;
}

export function initialStationId(state: GoalBotState): string | null {
  return (
    [...state.ownStations].sort(
      (left, right) =>
        left.createdAt.getTime() - right.createdAt.getTime() || left.id.localeCompare(right.id)
    )[0]?.id ?? null
  );
}

export function seeksMoreForeignContact(state: GoalBotState, profile: BotProfile): boolean {
  return (
    profile === 'warlord' &&
    !state.visibleStations.some((visible) => !visible.isOwn) &&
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

/** Check if a station can afford a set of costs given its current resources. */
export const canAfford = (station: StationSnapshot, costs: readonly ResourceCost[]): boolean =>
  costs.every((c) => (station.resources[c.resourceKey] ?? 0) >= c.amount);

export const moleCost = () => MINER_COST;

/** The same research multipliers the services apply to the owner's stations. */
export const stationModifiers = (station: StationSnapshot) => researchModifiers(station.research);

export function effectiveCargo(station: StationSnapshot, baseCargo: number): number {
  return baseCargo * stationModifiers(station).cargo;
}

export function travelFactor(station: StationSnapshot): number {
  return 1 / stationModifiers(station).speed;
}

export const buildingUpgradeCost = (station: StationSnapshot, buildingKey: BuildingKey) => {
  const row = station.buildings.find((building) => building.buildingKey === buildingKey);
  const level = row?.level ?? 0;
  return discountedBuildingUpgradeCost(
    buildingKey,
    level + 1,
    stationModifiers(station).buildingCost * repairFactor(level + 1, row?.peakLevel ?? 0)
  );
};

/** Bombers took levels that the station can have back at half the price. */
export const isDamaged = (row: { level: number; peakLevel: number }): boolean =>
  row.level < row.peakLevel;

export const defenseUpgradeCost = (
  station: StationSnapshot,
  upgradeKey: DefenseUpgradeKey,
  targetLevel: number
) => {
  const peak = station.defense.find((row) => row.upgradeKey === upgradeKey)?.peakLevel ?? 0;
  return applyBuildingCostDiscount(
    calculateDefenseUpgradeCost(upgradeKey, targetLevel),
    repairFactor(targetLevel, peak)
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

function asteroidStorageFit(
  station: StationSnapshot,
  asteroid: GoalBotState['visibleAsteroids'][number]
) {
  const resources = entriesOf(asteroid.remainingByResource).filter(([, amount]) => amount > 0);
  if (resources.length === 0 || station.storageCapacity <= 0) return 0;
  const total = resources.reduce((sum, [, amount]) => sum + amount, 0);
  const storable = resources.reduce((sum, [resourceKey, amount]) => {
    const room = Math.max(0, station.storageCapacity - (station.resources[resourceKey] ?? 0));
    return sum + Math.min(amount, room);
  }, 0);
  return total > 0 ? storable / total : 0;
}

// ---------------------------------------------------------------------------
// Asteroid selection
// ---------------------------------------------------------------------------

export function selectBestAsteroid(
  state: GoalBotState,
  station: StationSnapshot,
  spacecraftKey: string
): { id: string; x: number; y: number } | null {
  const spacecraft = getSpacecraft(spacecraftKey);
  if (!spacecraft) return null;

  const candidates = state.visibleAsteroids
    .filter((a) => a.remainingAmount > 0 && canMineAsteroid(spacecraftKey, a.size, a.kind))
    .map((a) => {
      const storageFit = asteroidStorageFit(station, a);
      const distance = calcDistance(station, a);
      const miningRate = spacecraft.miningRate * stationModifiers(station).miningRate;
      const cargoCapacity = effectiveCargo(station, spacecraft.cargo);
      const delivery = calculateMiningCycle({
        distance,
        speed: spacecraft.speed / travelFactor(station),
        miningRate,
        cargoCapacity,
        minerCount: 1,
        remainingAmount: a.remainingAmount,
      }).totalDeliveryPerHour;
      return { asteroid: a, score: delivery * storageFit, storageFit };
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

/** The resource an asteroid holds most of, as the beginner missions count it. */
export const primaryResource = (asteroid?: {
  remainingByResource: ResourceMap;
}): ResourceKey | null =>
  entriesOf(asteroid?.remainingByResource ?? {}).reduce<[ResourceKey, number] | null>(
    (best, entry) => (entry[1] > 0 && (!best || entry[1] > best[1]) ? entry : best),
    null
  )?.[0] ?? null;

/** Crew places still free in the station's Dock or Hangar. */
export function freeCrewCapacity(station: StationSnapshot, building: CrewBuilding): number {
  const level = stationBuildingLevels(station)[building] ?? 0;
  return (
    calculateCrewCapacity(building, level, stationModifiers(station).crew) -
    calculateCrewUsage(building, station.fleets) -
    calculateCrewUsage(building, station.builds)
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

/** Next step toward one more spacecraft: wait, raise a required building or its Dock or Hangar, build. */
export function stepTowardSpacecraft(
  state: GoalBotState,
  station: StationSnapshot,
  key: string,
  purpose: string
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
  if (freeCrewCapacity(station, definition.crewBuilding) < definition.crew) {
    return stepTowardBuildingLevel(
      state,
      station,
      definition.crewBuilding,
      `${definition.name} crew for ${purpose}`
    );
  }
  if (canAfford(station, definition.costs)) {
    return {
      type: 'success',
      intent: { type: 'build_spacecraft', stationId: station.id, spacecraftKey: key, amount: 1 },
      reason: `Building ${definition.name} for ${purpose} at ${station.name}`,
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
