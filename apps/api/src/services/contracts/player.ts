import {
  buildingKeys,
  entriesOf,
  resourceKeys,
  type BuildingKey,
  type DefenseUpgradeKey,
  type ResearchLevels,
  type ResourceKey,
  type ResourceMap,
} from '@orions-frontier/shared';
import {
  calculateStorageCapacity,
  CONTRACTS,
  researchModifiers,
  resources,
} from '@orions-frontier/game-config';

export interface ContractStation {
  id: string;
  buildings: Record<BuildingKey, number>;
  defenses: Record<DefenseUpgradeKey, number>;
  stock: ResourceMap;
  /** Crew places the hangar still has. */
  freeCrew: number;
}

/** What the Relay knows about a player when it draws the offers of a day. */
export interface ContractPlayer {
  influence: number;
  stations: readonly ContractStation[];
  research: ResearchLevels;
  /** What the miners brought home per hour lately, including what a full storage lost. */
  minedPerHour: ResourceMap;
  /** Reserves of the asteroids the player knows and can mine. */
  reachableReserves: ResourceMap;
  /** Ships by key, over all stations. */
  fleet: Record<string, number>;
}

export const isRare = (key: ResourceKey) => resources[key].rarity === 'rare';
const weightOf = (key: ResourceKey) => (isRare(key) ? CONTRACTS.RARE_WEIGHT : 1);

/** Amounts in units of the basic resources. */
export const valueOf = (amounts: ResourceMap): number =>
  entriesOf(amounts).reduce((sum, [key, amount]) => sum + amount * weightOf(key), 0);

export function addAmounts(...maps: readonly ResourceMap[]): ResourceMap {
  const sum: ResourceMap = {};
  for (const map of maps) {
    for (const [key, amount] of entriesOf(map)) sum[key] = (sum[key] ?? 0) + amount;
  }
  return sum;
}

export const costMap = (
  costs: readonly { resourceKey: ResourceKey; amount: number }[]
): ResourceMap =>
  addAmounts(...costs.map(({ resourceKey, amount }) => ({ [resourceKey]: amount })));

/** Least income for the player's influence. */
export const floorOf = (player: ContractPlayer): number =>
  CONTRACTS.INCOME_FLOORS.find(({ influence }) => player.influence >= influence)?.perHour ?? 0;

/** Value per hour that contracts are measured in: what is mined, but at least the influence's floor. */
export const incomeOf = (player: ContractPlayer): number =>
  Math.max(valueOf(player.minedPerHour), floorOf(player));

export const storageOf = (player: ContractPlayer, station: ContractStation): number =>
  calculateStorageCapacity(station.buildings.warehouse, researchModifiers(player.research).storage);

/** What the station can still take in of a resource. */
export const roomFor = (player: ContractPlayer, station: ContractStation, key: ResourceKey) =>
  Math.max(0, storageOf(player, station) - (station.stock[key] ?? 0));

/** Whether the station can ever hold enough to pay `cost` at once. */
export const fitsStorage = (player: ContractPlayer, station: ContractStation, cost: ResourceMap) =>
  resourceKeys.every((key) => (cost[key] ?? 0) <= storageOf(player, station));

/** Research is paid from one station, so the best stocked one decides. */
export const richestStation = (player: ContractPlayer): ContractStation | undefined =>
  [...player.stations].sort((a, b) => valueOf(b.stock) - valueOf(a.stock))[0];

/** The station's middle building; of an even number the upper one. */
export function middleLevel({ buildings }: ContractStation): number {
  const levels = buildingKeys.map((key) => buildings[key]).sort((a, b) => a - b);
  return levels[Math.floor(levels.length / 2)] ?? 1;
}

export const highestBuildings = (player: ContractPlayer) =>
  Object.fromEntries(
    buildingKeys.map((key) => [key, Math.max(0, ...player.stations.map((s) => s.buildings[key]))])
  );

/**
 * Payable from `stock` and one day of mining. For a basic resource that is short, the player can move
 * some of the miners, if they know asteroids with enough of it.
 */
export function isAffordable(player: ContractPlayer, stock: ResourceMap, cost: ResourceMap) {
  const { minedPerHour, reachableReserves } = player;
  let movable =
    CONTRACTS.MOVABLE_MINING *
    24 *
    Object.values(minedPerHour).reduce((sum, rate) => sum + rate, 0);
  return resourceKeys.every((key) => {
    const mined = (minedPerHour[key] ?? 0) * 24;
    const short = (cost[key] ?? 0) - (stock[key] ?? 0) - mined;
    if (short <= 0) return true;
    movable -= short;
    return !isRare(key) && movable >= 0 && mined + short <= (reachableReserves[key] ?? 0);
  });
}
