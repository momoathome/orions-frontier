import {
  buildingKeys,
  defenseUpgradeKeys,
  researchKeys,
  resourceKeys,
  type ContractTarget,
  type ResearchLane,
  type ResourceMap,
} from '@orions-frontier/shared';
import {
  calculateBuildingBuildTime,
  calculateConstructionSpeedBonus,
  calculateDefenseUpgradeBuildTime,
  calculateDefenseUpgradeCost,
  calculateResearchCost,
  calculateResearchDuration,
  CONTRACTS,
  discountedBuildingUpgradeCost,
  durationFactor,
  getBuilding,
  getDefenseUpgrade,
  getResearchDefinition,
  requirementBlockers,
  researchBlockers,
  researchDefinitions,
  researchModifiers,
  spacecrafts,
} from '@orions-frontier/game-config';
import {
  addAmounts,
  costMap,
  fitsStorage,
  highestBuildings,
  incomeOf,
  isAffordable,
  isRare,
  middleLevel,
  richestStation,
  roomFor,
  valueOf,
  type ContractPlayer,
  type ContractStation,
} from './player.js';

interface Levels {
  fromLevel: number;
  toLevel: number;
}

/** One upgrade, or several that would each be too little on their own, up to one level. */
interface Upgrades<K extends string> {
  toLevel: number;
  upgrades: { key: K; fromLevel: number }[];
}

/** A contract the player could get today. */
export interface ContractCandidate {
  target: ContractTarget;
  /** Hours of income it diverts. */
  effort: number;
  /** Time to fulfil it. */
  hours: number;
  /** The more neglected, the likelier it is drawn. */
  weight: number;
}

/** Two contracts with the same key ask for the same thing. */
export function targetKey(target: ContractTarget): string {
  switch (target.kind) {
    case 'mining':
      return `mining:${target.resourceKey}`;
    case 'research':
      return `research:${target.key}`;
    case 'building':
    case 'defense':
      return `${target.kind}:${target.stationId}:${target.upgrades.map(({ key }) => key).join('+')}`;
    case 'shipyard':
      return `shipyard:${target.spacecraftKey}`;
  }
}

/** The station an upgrade is asked for at; everything else counts wherever it is done. */
export const stationOf = (target: ContractTarget): string | null =>
  target.kind === 'building' || target.kind === 'defense' ? target.stationId : null;

/** Whether the same work would count for both, also if only one of several upgrades is shared. */
export function overlaps(a: ContractTarget, b: ContractTarget): boolean {
  if (
    (a.kind === 'building' || a.kind === 'defense') &&
    (b.kind === 'building' || b.kind === 'defense')
  ) {
    const keys = new Set<string>(a.upgrades.map(({ key }) => key));
    return a.stationId === b.stationId && b.upgrades.some(({ key }) => keys.has(key));
  }
  return targetKey(a) === targetKey(b);
}

const roundTarget = (amount: number) => {
  const step = amount >= 10_000 ? 1_000 : 100;
  return Math.ceil(amount / step) * step;
};

const inRange = (effort: number) =>
  effort >= CONTRACTS.EFFORT.MIN && effort <= CONTRACTS.EFFORT.MAX;

/** Asks for more of what the miners bring little of, so some of them have to move. */
function miningCandidates(player: ContractPlayer): ContractCandidate[] {
  const { MAX_SHARE, PACE, MIN_TARGET_SHARE } = CONTRACTS.MINING;
  const total = Object.values(player.minedPerHour).reduce((sum, rate) => sum + rate, 0);
  if (total <= 0) return [];
  const { visibleResources } = researchModifiers(player.research);

  return resourceKeys.flatMap((resourceKey) => {
    const pace = player.minedPerHour[resourceKey] ?? 0;
    const share = pace / total;
    if (share > MAX_SHARE || !visibleResources.includes(resourceKey)) return [];
    // A quarter of the fleet on Kyber would be far more than any contract may ask for.
    const targetShare = Math.max(share * PACE, isRare(resourceKey) ? 0 : MIN_TARGET_SHARE);
    // Only what fits the storage counts, so a target beyond the free room gets half the amount and time.
    const room = player.stations.reduce((sum, s) => sum + roomFor(player, s, resourceKey), 0);
    const hours = [CONTRACTS.HOURS, CONTRACTS.HOURS / 2].find(
      (time) => roundTarget(targetShare * total * time) <= room
    );
    if (!hours) return [];
    const amount = roundTarget(targetShare * total * hours);
    if (amount > (player.reachableReserves[resourceKey] ?? 0)) return [];
    const atCurrentPace = Math.round(pace * hours);
    const effort = valueOf({ [resourceKey]: amount - atCurrentPace }) / incomeOf(player);
    if (!inRange(effort)) return [];
    return [
      {
        target: { kind: 'mining', resourceKey, amount, atCurrentPace, share, targetShare },
        effort,
        hours,
        weight: 1,
      },
    ];
  });
}

/**
 * As many levels from `fromLevel` as it takes for a contract worth its place on the board; null if
 * even that is too little, or the first level already too much.
 */
function bundleLevels(
  player: ContractPlayer,
  station: ContractStation,
  fromLevel: number,
  highest: number,
  level: (target: number) => { cost: ResourceMap; seconds: number; open: boolean }
): (Levels & Pick<ContractCandidate, 'effort' | 'hours'>) | null {
  const income = incomeOf(player);
  let [toLevel, cost, seconds, effort]: [number, ResourceMap, number, number] = [
    fromLevel,
    {},
    0,
    0,
  ];
  while (toLevel < highest && effort < CONTRACTS.EFFORT.BUNDLE) {
    const next = level(toLevel + 1);
    const sum = addAmounts(cost, next.cost);
    if (!next.open || !fitsStorage(player, station, next.cost)) break;
    if (!isAffordable(player, station.stock, sum)) break;
    if (valueOf(sum) / income > CONTRACTS.EFFORT.MAX) break;
    toLevel += 1;
    cost = sum;
    seconds += next.seconds;
    effort = valueOf(sum) / income;
  }
  return inRange(effort)
    ? { fromLevel, toLevel, effort, hours: CONTRACTS.HOURS + Math.ceil(seconds / 3_600) }
    : null;
}

interface OpenUpgrade<K extends string> {
  key: K;
  fromLevel: number;
  maxLevel: number;
}

/**
 * Brings several upgrades to one common level, the weakest first, until together they are worth a
 * place on the board. `highest` is only exceeded, up to `stretch`, if that is too little for a
 * contract; null if even then it is.
 */
function bundleTogether<K extends string>(
  player: ContractPlayer,
  station: ContractStation,
  open: readonly OpenUpgrade<K>[],
  { highest, stretch }: { highest: number; stretch: number },
  level: (key: K, target: number) => { cost: ResourceMap; seconds: number }
) {
  const income = incomeOf(player);
  const weakestFirst = [...open].sort((a, b) => a.fromLevel - b.fromLevel);
  const lowest = weakestFirst[0]?.fromLevel ?? stretch;
  let best: (Upgrades<K> & Pick<ContractCandidate, 'effort' | 'hours'>) | null = null;
  for (let toLevel = lowest + 1; toLevel <= (best ? highest : stretch); toLevel += 1) {
    const upgrades: Upgrades<K>['upgrades'] = [];
    let cost: ResourceMap = {};
    let seconds = 0;
    for (const { key, fromLevel, maxLevel } of weakestFirst) {
      if (fromLevel >= toLevel || toLevel > maxLevel) continue;
      const steps = Array.from({ length: toLevel - fromLevel }, (_, step) =>
        level(key, fromLevel + step + 1)
      );
      const sum = addAmounts(cost, ...steps.map((step) => step.cost));
      if (!steps.every((step) => fitsStorage(player, station, step.cost))) continue;
      if (!isAffordable(player, station.stock, sum)) continue;
      if (valueOf(sum) / income > CONTRACTS.EFFORT.MAX) continue;
      upgrades.push({ key, fromLevel });
      cost = sum;
      seconds += steps.reduce((all, step) => all + step.seconds, 0);
    }
    const effort = valueOf(cost) / income;
    if (inRange(effort) && effort > (best?.effort ?? 0)) {
      best = { toLevel, upgrades, effort, hours: CONTRACTS.HOURS + Math.ceil(seconds / 3_600) };
    }
    if (effort >= CONTRACTS.EFFORT.BUNDLE) break;
  }
  return best;
}

/**
 * Buildings or defenses at or below the station's middle building: each that is worth a contract on
 * its own, and the ones that are too little together.
 */
function upgradeCandidates<K extends string>(
  player: ContractPlayer,
  station: ContractStation,
  open: readonly OpenUpgrade<K>[],
  toTarget: (upgrades: Upgrades<K>) => ContractTarget,
  level: (key: K, target: number) => { cost: ResourceMap; seconds: number }
): ContractCandidate[] {
  const middle = middleLevel(station);
  const highest = middle + CONTRACTS.EFFORT.LEVELS_ABOVE;
  const stretch = middle + CONTRACTS.EFFORT.STRETCH;
  const behind = open.filter(({ fromLevel }) => fromLevel <= middle);
  const tooSmall: OpenUpgrade<K>[] = [];
  const alone = behind.flatMap((upgrade): ContractCandidate[] => {
    const { key, fromLevel, maxLevel } = upgrade;
    const bundle = bundleLevels(
      player,
      station,
      fromLevel,
      Math.min(highest, maxLevel),
      (target) => ({ ...level(key, target), open: true })
    );
    if (!bundle) {
      tooSmall.push(upgrade);
      return [];
    }
    const { toLevel, effort, hours } = bundle;
    const target = toTarget({ toLevel, upgrades: [{ key, fromLevel }] });
    return [{ target, effort, hours, weight: 1 + middle - fromLevel }];
  });
  const together = bundleTogether(player, station, tooSmall, { highest, stretch }, level);
  if (!together) return alone;
  const { effort, hours, ...upgrades } = together;
  const lowest = Math.min(...upgrades.upgrades.map(({ fromLevel }) => fromLevel));
  return [...alone, { target: toTarget(upgrades), effort, hours, weight: 1 + middle - lowest }];
}

function stationCandidates(player: ContractPlayer, station: ContractStation): ContractCandidate[] {
  const modifiers = researchModifiers(player.research);
  const speed = durationFactor(
    calculateConstructionSpeedBonus(station.buildings.core) + modifiers.constructionBonus
  );
  const stationId = station.id;
  const buildings = upgradeCandidates(
    player,
    station,
    buildingKeys.map((key) => ({
      key,
      fromLevel: station.buildings[key],
      maxLevel: getBuilding(key).maxLevel,
    })),
    (upgrades) => ({ kind: 'building', stationId, ...upgrades }),
    (key, level) => ({
      cost: costMap(discountedBuildingUpgradeCost(key, level, modifiers.buildingCost)),
      seconds: calculateBuildingBuildTime(key, level) * speed,
    })
  );
  const defenses = upgradeCandidates(
    player,
    station,
    defenseUpgradeKeys.flatMap((key) => {
      const { maxLevel, requirements } = getDefenseUpgrade(key);
      const blockers = requirementBlockers(requirements, player.research, station.buildings);
      return blockers.length > 0 ? [] : [{ key, fromLevel: station.defenses[key], maxLevel }];
    }),
    (upgrades) => ({ kind: 'defense', stationId, ...upgrades }),
    (key, level) => ({
      cost: costMap(calculateDefenseUpgradeCost(key, level)),
      seconds: calculateDefenseUpgradeBuildTime(key, level) * speed,
    })
  );
  return [...buildings, ...defenses];
}

/** Research branches, the one with the least invested in it first. */
function lanesByNeglect(player: ContractPlayer): ResearchLane[] {
  const invested = new Map<ResearchLane, number>();
  for (const { key, lane } of researchDefinitions) {
    let sum = invested.get(lane) ?? 0;
    for (let level = 1; level <= (player.research[key] ?? 0); level += 1) {
      sum += valueOf(costMap(calculateResearchCost(key, level)));
    }
    invested.set(lane, sum);
  }
  return [...invested.entries()].sort(([, a], [, b]) => a - b).map(([lane]) => lane);
}

/** From the two most neglected branches that have something fitting to offer. */
function researchCandidates(player: ContractPlayer): ContractCandidate[] {
  const buildings = highestBuildings(player);
  const laboratories = player.stations.map((station) => station.buildings.laboratory);
  const station = richestStation(player);
  if (!station) return [];

  const inLane = (lane: ResearchLane) =>
    researchKeys.flatMap((key): ContractCandidate[] => {
      const definition = getResearchDefinition(key);
      if (definition?.lane !== lane) return [];
      const from = player.research[key] ?? 0;
      const bundle = bundleLevels(player, station, from, definition.maxLevel, (level) => ({
        cost: costMap(calculateResearchCost(key, level)),
        seconds: calculateResearchDuration(key, level, laboratories),
        open:
          researchBlockers(key, { ...player.research, [key]: level - 1 }, buildings).length === 0,
      }));
      if (!bundle) return [];
      const { effort, hours, ...levels } = bundle;
      return [{ target: { kind: 'research', key, ...levels }, effort, hours, weight: 1 }];
    });
  return lanesByNeglect(player)
    .map(inLane)
    .filter((found) => found.length > 0)
    .slice(0, 2)
    .flat();
}

/** Miners or warships, whichever takes up less crew in the fleet. */
function shipyardCandidates(player: ContractPlayer): ContractCandidate[] {
  const crewOf = (warships: boolean) =>
    spacecrafts
      .filter(({ role }) => (warships ? role === 'fighter' || role === 'bomber' : role === 'miner'))
      .reduce((sum, { key, crew }) => sum + crew * (player.fleet[key] ?? 0), 0);
  const wantsWarships = crewOf(true) < crewOf(false);
  const income = incomeOf(player);

  return spacecrafts.flatMap(({ key, role, crew, costs, requirements }): ContractCandidate[] => {
    const warship = role === 'fighter' || role === 'bomber';
    if (wantsWarships ? !warship : role !== 'miner') return [];
    const cost = costMap(costs);
    const worth = (hours: number) => Math.ceil((hours * income) / valueOf(cost));
    const { MANY, MAX } = CONTRACTS.SHIPS_ASKED;
    const amount = Math.min(
      worth(CONTRACTS.EFFORT.BUNDLE),
      Math.max(MANY, worth(CONTRACTS.EFFORT.MIN))
    );
    if (amount > MAX) return [];
    const effort = (amount * valueOf(cost)) / income;
    const total = addAmounts(...Array.from({ length: amount }, () => cost));
    const station = player.stations.find(
      ({ buildings, freeCrew, stock }) =>
        requirementBlockers(requirements, player.research, buildings).length === 0 &&
        freeCrew >= amount * crew &&
        isAffordable(player, stock, total)
    );
    if (!station || !inRange(effort)) return [];
    const target = {
      kind: 'shipyard' as const,
      stationId: station.id,
      spacecraftKey: key,
      amount,
    };
    return [{ target, effort, hours: CONTRACTS.HOURS, weight: 1 }];
  });
}

/** Everything the Relay could ask of the player today. */
export const listCandidates = (player: ContractPlayer): ContractCandidate[] => [
  ...miningCandidates(player),
  ...player.stations.flatMap((station) => stationCandidates(player, station)),
  ...researchCandidates(player),
  ...shipyardCandidates(player),
];
