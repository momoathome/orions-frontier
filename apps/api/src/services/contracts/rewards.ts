import {
  buildingKeys,
  entriesOf,
  researchKeys,
  resourceKeys,
  type BuildingKey,
  type ResearchKey,
  type ResourceKey,
  type ResourceMap,
} from '@orions-frontier/shared';
import {
  calculateResearchCost,
  CONTRACTS,
  discountedBuildingUpgradeCost,
  getBuilding,
  requireSpacecraft,
  requirementBlockers,
  researchBlockers,
  researchModifiers,
  spacecrafts,
} from '@orions-frontier/game-config';
import type { SeededRng } from '../../lib/world-gen/rng.js';
import type { ContractTarget } from './candidates.js';
import {
  addAmounts,
  costMap,
  fitsStorage,
  floorOf,
  highestBuildings,
  incomeOf,
  isRare,
  richestStation,
  roomFor,
  storageOf,
  valueOf,
  type ContractPlayer,
} from './player.js';

export type RewardKind = 'supplies' | 'grant' | 'ships';

type Goal = { cost: ResourceMap; level: number } & (
  { kind: 'building'; stationId: string; key: BuildingKey } | { kind: 'research'; key: ResearchKey }
);

export interface ContractReward {
  kind: RewardKind;
  resources: ResourceMap;
  spacecraft: { key: string; amount: number } | null;
  /** Grants only: what the resources are meant for and how much of it they cover. */
  goal: { kind: Goal['kind']; key: string; level: number; covered: number } | null;
}

/** The next level of every building and research the player could start. */
function openGoals(player: ContractPlayer): Goal[] {
  const { buildingCost } = researchModifiers(player.research);
  const highest = highestBuildings(player);
  return [
    ...player.stations.flatMap((station) =>
      buildingKeys
        .filter((key) => station.buildings[key] < getBuilding(key).maxLevel)
        .map((key): Goal => {
          const level = station.buildings[key] + 1;
          const cost = costMap(discountedBuildingUpgradeCost(key, level, buildingCost));
          return { kind: 'building', stationId: station.id, key, level, cost };
        })
    ),
    ...researchKeys
      .filter((key) => researchBlockers(key, player.research, highest).length === 0)
      .map((key): Goal => {
        const level = (player.research[key] ?? 0) + 1;
        return { kind: 'research', key, level, cost: costMap(calculateResearchCost(key, level)) };
      }),
  ];
}

/** Resources by how long the player would have to mine for what the open goals still need. */
function scarcity(player: ContractPlayer): ResourceKey[] {
  const { visibleResources } = researchModifiers(player.research);
  const needed = addAmounts(...openGoals(player).map(({ cost }) => cost));
  const stock = addAmounts(...player.stations.map((station) => station.stock));
  const hours = (key: ResourceKey) =>
    ((needed[key] ?? 0) - (stock[key] ?? 0)) /
    Math.max(player.minedPerHour[key] ?? 0, (incomeOf(player) * 0.05) / valueOf({ [key]: 1 }));
  return resourceKeys
    .filter((key) => !isRare(key) || (visibleResources.includes(key) && hours(key) > 0))
    .sort((a, b) => hours(b) - hours(a));
}

/**
 * The most a reward pays of one resource. Basic ones the player hardly mines count with an average
 * share of the basic income, rare ones with the same value.
 */
export function mostOf(player: ContractPlayer, key: ResourceKey): number {
  const basicKeys = resourceKeys.filter((other) => !isRare(other));
  const mined = basicKeys.reduce((sum, other) => sum + (player.minedPerHour[other] ?? 0), 0);
  const average = Math.max(mined, floorOf(player)) / basicKeys.length / valueOf({ [key]: 1 });
  return CONTRACTS.REWARD.MAX_HOURS_OF_ONE * Math.max(player.minedPerHour[key] ?? 0, average);
}

/** Rounds down to tens for basic resources, and to nothing for a few units of a rare one. */
function wholeAmount(key: ResourceKey, value: number): number {
  if (!isRare(key)) return Math.floor(value / 10) * 10;
  const amount = Math.floor(value / CONTRACTS.RARE_WEIGHT);
  return amount >= CONTRACTS.REWARD.MIN_RARE_AMOUNT ? amount : 0;
}

/**
 * Pays `value` in the scarcest resources, first in those a station has room for right now; less if
 * the most of every resource does not add up to it.
 */
function supplies(player: ContractPlayer, value: number, asked: ResourceKey | null): ResourceMap {
  const { MAX_RARE_SHARE, MIN_PART } = CONTRACTS.REWARD;
  const keys = scarcity(player).filter((key) => key !== asked);
  const free = (key: ResourceKey) =>
    Math.max(0, ...player.stations.map((station) => roomFor(player, station, key)));
  // With every storage full, the player has a week to make room.
  const capacity = Math.max(0, ...player.stations.map((station) => storageOf(player, station)));

  const amounts: ResourceMap = {};
  let rareLeft = value * MAX_RARE_SHARE;
  for (const room of [free, () => capacity]) {
    for (const key of keys) {
      const left = value - valueOf(amounts);
      const wanted = wholeAmount(key, isRare(key) ? Math.min(left, rareLeft) : left);
      const allowed = wholeAmount(key, valueOf({ [key]: mostOf(player, key) }));
      const amount = Math.min(Math.min(room(key), allowed) - (amounts[key] ?? 0), wanted);
      const paid = valueOf({ [key]: amount });
      if (amount <= 0 || paid < Math.min(left, value * MIN_PART) - 10) continue;
      if (isRare(key) && amount < CONTRACTS.REWARD.MIN_RARE_AMOUNT) continue;
      amounts[key] = (amounts[key] ?? 0) + amount;
      if (isRare(key)) rareLeft -= paid;
    }
  }
  return amounts;
}

/** What a goal still needs beyond the stock of the station that pays for it; null if it never fits. */
function missingFor(player: ContractPlayer, goal: Goal): ResourceMap | null {
  const station =
    goal.kind === 'building'
      ? player.stations.find(({ id }) => id === goal.stationId)
      : richestStation(player);
  if (!station || !fitsStorage(player, station, goal.cost)) return null;
  return Object.fromEntries(
    entriesOf(goal.cost)
      .map(([key, amount]): [ResourceKey, number] => [key, amount - (station.stock[key] ?? 0)])
      .filter(([, amount]) => amount > 0)
  );
}

/** Splits `value` over what a goal still needs; null if that would leave crumbs or a surplus. */
function splitOver(missing: ResourceMap, value: number): ResourceMap | null {
  const { MAX_RARE_SHARE, MIN_PART } = CONTRACTS.REWARD;
  const total = valueOf(missing);
  const amounts: ResourceMap = {};
  let rareLeft = value * MAX_RARE_SHARE;
  for (const [key, amount] of entriesOf(missing)) {
    if (!isRare(key)) continue;
    // Raised to the least noticeable amount where the goal needs that much.
    const least = valueOf({ [key]: Math.min(amount, CONTRACTS.REWARD.MIN_RARE_AMOUNT) });
    const part = Math.min(rareLeft, Math.max(least, (value * valueOf({ [key]: amount })) / total));
    const whole = wholeAmount(key, part);
    if (whole === 0) continue;
    amounts[key] = whole;
    rareLeft -= valueOf({ [key]: whole });
  }

  const left = value - valueOf(amounts);
  const basics = entriesOf(missing).filter(([key]) => !isRare(key));
  const sumOf = (parts: typeof basics) => parts.reduce((sum, [, amount]) => sum + amount, 0);
  const worthwhile = basics.filter(
    ([, amount]) => (left * amount) / sumOf(basics) >= value * MIN_PART
  );
  const needed = sumOf(worthwhile);
  if (needed < left) return null;
  for (const [key, amount] of worthwhile) amounts[key] = wholeAmount(key, (left * amount) / needed);
  return amounts;
}

/** Whether the contract itself asks for what the goal is. */
const isAskedFor = (goal: Goal, target: ContractTarget) =>
  goal.kind === 'building'
    ? target.kind === 'building' &&
      target.stationId === goal.stationId &&
      target.upgrades.some(({ key }) => key === goal.key)
    : target.kind === 'research' && target.key === goal.key;

/** Pays what one open goal still needs, if `value` covers a fair part of it; null if there is none. */
function grant(
  player: ContractPlayer,
  value: number,
  target: ContractTarget,
  rng: SeededRng
): ContractReward | null {
  const asked = target.kind === 'mining' ? target.resourceKey : null;
  const { visibleResources } = researchModifiers(player.research);
  const options = openGoals(player).flatMap((goal): ContractReward[] => {
    const missing = missingFor(player, goal);
    if (isAskedFor(goal, target) || !missing) return [];
    const covered = value / valueOf(missing);
    if (covered > 1 || covered < CONTRACTS.REWARD.MIN_GRANT_COVER) return [];
    const payable = entriesOf(missing).filter(
      ([resource]) => resource !== asked && visibleResources.includes(resource)
    );
    const amounts = splitOver(Object.fromEntries(payable), value);
    if (!amounts) return [];
    if (entriesOf(amounts).some(([key, amount]) => amount > mostOf(player, key))) return [];
    return [
      {
        kind: 'grant',
        resources: amounts,
        spacecraft: null,
        goal: { kind: goal.kind, key: goal.key, level: goal.level, covered },
      },
    ];
  });
  return options.length > 0 ? rng.pick(options) : null;
}

/** One of the three best ships the player can build and has room for, the rest in supplies. */
function ships(
  player: ContractPlayer,
  value: number,
  asked: ResourceKey | null,
  rng: SeededRng
): ContractReward | null {
  const { MAX_SHIP_SHARE, MAX_SHIPS, MAX_MINERS, MIN_PART } = CONTRACTS.REWARD;
  const options = spacecrafts
    .flatMap(({ key, role, crew, costs, requirements }) => {
      if (role === 'colony') return [];
      const cost = valueOf(costMap(costs));
      const freeCrew = Math.max(
        0,
        ...player.stations
          .filter(
            ({ buildings }) =>
              requirementBlockers(requirements, player.research, buildings).length === 0
          )
          .map((station) => station.freeCrew)
      );
      const amount = Math.min(
        Math.floor((value * MAX_SHIP_SHARE) / cost),
        Math.floor(freeCrew / crew),
        role === 'miner' ? MAX_MINERS : MAX_SHIPS
      );
      return amount > 0 && amount * cost >= value * MIN_PART ? [{ key, amount, cost }] : [];
    })
    .sort((a, b) => b.cost - a.cost)
    .slice(0, 3);
  if (options.length === 0) return null;
  const { key, amount, cost } = rng.pick(options);
  return {
    kind: 'ships',
    resources: supplies(player, value - amount * cost, asked),
    spacecraft: { key, amount },
    goal: null,
  };
}

/** What a reward is worth in units of the basic resources. */
export const rewardValue = ({ resources, spacecraft }: ContractReward): number =>
  valueOf(resources) +
  (spacecraft ? spacecraft.amount * valueOf(costMap(requireSpacecraft(spacecraft.key).costs)) : 0);

/** Pays `value` in the wanted kind, or in supplies if that kind does not fit the player. */
export function buildReward(
  player: ContractPlayer,
  target: ContractTarget,
  value: number,
  kind: RewardKind,
  rng: SeededRng
): ContractReward {
  const asked = target.kind === 'mining' ? target.resourceKey : null;
  const wanted =
    kind === 'grant'
      ? grant(player, value, target, rng)
      : kind === 'ships'
        ? ships(player, value, asked, rng)
        : null;
  return (
    wanted ?? {
      kind: 'supplies',
      resources: supplies(player, value, asked),
      spacecraft: null,
      goal: null,
    }
  );
}
