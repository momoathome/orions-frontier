import {
  buildingKeys,
  defenseUpgradeKeys,
  required,
  researchKeys,
  resourceKeys,
  type BuildingKey,
  type DefenseUpgradeKey,
  type ResearchLevels,
  type ResourceMap,
} from '@orions-frontier/shared';
import {
  calculateBuildingUpgradeCost,
  calculateCrewCapacity,
  calculateInfluence,
  calculateResearchCost,
  calculateStorageCapacity,
  defenseUpgrades,
  requirementBlockers,
  researchBlockers,
  researchModifiers,
  spacecrafts,
} from '@orions-frontier/game-config';
import { SeededRng } from '../../lib/world-gen/rng.js';
import type { ContractPlayer, ContractStation } from '../../services/contracts/index.js';

/** Building level the home station is built around, and what its miners bring per hour. */
const STAGES = [
  { level: 2, perHour: 500 },
  { level: 3, perHour: 900 },
  { level: 4, perHour: 1_300 },
  { level: 6, perHour: 1_900 },
  { level: 8, perHour: 2_600 },
  { level: 9, perHour: 3_400 },
  { level: 11, perHour: 5_000 },
  { level: 13, perHour: 7_500 },
  { level: 15, perHour: 11_000 },
  { level: 18, perHour: 16_000 },
] as const;

const STYLES = [
  'balanced',
  'uneven buildings',
  'one building left behind',
  'no defenses',
  'only miners',
  'many warships',
  'raider with few miners',
  'colonies',
  'storage full, one resource missing',
  'hangar full, mines one resource',
] as const;
type Style = (typeof STYLES)[number];

const record = <K extends string>(keys: readonly K[], level: (key: K) => number) => {
  const levels: Partial<Record<K, number>> = {};
  for (const key of keys) levels[key] = level(key);
  return levels;
};

function buildingLevels(style: Style, level: number, rng: SeededRng): Record<BuildingKey, number> {
  const behind = rng.pick(buildingKeys);
  const spread = style === 'uneven buildings' ? Math.ceil(level / 2) : 1;
  const at = (key: BuildingKey) => {
    if (style === 'one building left behind' && key === behind) return 1;
    return Math.min(20, Math.max(1, level + rng.nextInt(-spread, spread === 1 ? 0 : spread)));
  };
  const levels = record(buildingKeys, at);
  return {
    core: levels.core ?? 1,
    shipyard: levels.shipyard ?? 1,
    warehouse: levels.warehouse ?? 1,
    scanner: levels.scanner ?? 1,
    hangar: levels.hangar ?? 1,
    laboratory: levels.laboratory ?? 1,
  };
}

function defenseLevels(
  style: Style,
  buildings: Record<BuildingKey, number>,
  research: ResearchLevels,
  rng: SeededRng
): Record<DefenseUpgradeKey, number> {
  const levels = record(defenseUpgradeKeys, (key) => {
    const { requirements, maxLevel } = required(
      defenseUpgrades.find((upgrade) => upgrade.key === key),
      key
    );
    if (style === 'no defenses' || style === 'only miners') return 0;
    if (requirementBlockers(requirements, research, buildings).length > 0) return 0;
    return Math.min(maxLevel, Math.max(0, buildings.core - rng.nextInt(1, 4)));
  });
  return {
    armor_plating: levels.armor_plating ?? 0,
    guardian_cannon: levels.guardian_cannon ?? 0,
    defense_drones: levels.defense_drones ?? 0,
    minefield: levels.minefield ?? 0,
  };
}

const total = (costs: readonly { amount: number }[]) =>
  costs.reduce((sum, { amount }) => sum + amount, 0);

/** Random open research until a share of what the buildings cost is spent. */
function researchLevels(buildings: Record<BuildingKey, number>, rng: SeededRng): ResearchLevels {
  let budget = 0;
  for (const key of buildingKeys) {
    for (let level = 2; level <= buildings[key]; level += 1) {
      budget += total(calculateBuildingUpgradeCost(key, level)) * 0.6;
    }
  }
  const research: ResearchLevels = {};
  for (;;) {
    const open = researchKeys.filter(
      (key) =>
        researchBlockers(key, research, buildings).length === 0 &&
        total(calculateResearchCost(key, (research[key] ?? 0) + 1)) <= budget
    );
    if (open.length === 0) return research;
    const key = rng.pick(open);
    const level = (research[key] ?? 0) + 1;
    budget -= total(calculateResearchCost(key, level));
    research[key] = level;
  }
}

/** Fills `crew` places with ships the station can build. */
function fleetOf(
  crew: number,
  minerShare: number,
  buildings: Record<BuildingKey, number>,
  research: ResearchLevels,
  rng: SeededRng
): Record<string, number> {
  const fleet: Record<string, number> = {};
  const buildable = spacecrafts.filter(
    ({ requirements, role }) =>
      role !== 'colony' && requirementBlockers(requirements, research, buildings).length === 0
  );
  const fill = (options: typeof buildable, places: number) => {
    for (let left = places; ;) {
      const fitting = options.filter((option) => option.crew <= left);
      if (fitting.length === 0) return;
      const ship = rng.pick(fitting);
      fleet[ship.key] = (fleet[ship.key] ?? 0) + 1;
      left -= ship.crew;
    }
  };
  fill(
    buildable.filter(({ role }) => role === 'miner'),
    crew * minerShare
  );
  fill(
    buildable.filter(({ role }) => role !== 'miner'),
    crew * (1 - minerShare)
  );
  return fleet;
}

const MINER_SHARE: Partial<Record<Style, number>> = {
  'only miners': 1,
  'many warships': 0.15,
  'raider with few miners': 0.08,
};

function miningMix(style: Style, research: ResearchLevels, rng: SeededRng): ResourceMap {
  if (style === 'hangar full, mines one resource') {
    return { [rng.pick(['carbon', 'titanium', 'hydrogenium'])]: 1 };
  }
  const { visibleResources } = researchModifiers(research);
  const missing = rng.pick(['carbon', 'titanium', 'hydrogenium']);
  const parts = visibleResources.map((key): [string, number] => {
    if (key === 'kyber_crystal') return [key, rng.nextFloat(0, 0.12)];
    if (key === 'astatine') return [key, rng.nextFloat(0, 0.05)];
    if (style === 'storage full, one resource missing' && key === missing) return [key, 0];
    return [key, rng.nextFloat(0.3, 1.2)];
  });
  const sum = parts.reduce((all, [, part]) => all + part, 0);
  return Object.fromEntries(parts.map(([key, part]) => [key, part / sum]));
}

/** Players spend what they mine, so a stock is a few hours of mining; only one style hoards. */
function stockOf(
  style: Style,
  capacity: number,
  perHour: number,
  mix: ResourceMap,
  research: ResearchLevels,
  rng: SeededRng
): ResourceMap {
  const { visibleResources } = researchModifiers(research);
  return Object.fromEntries(
    visibleResources.map((key) => {
      const rare = key === 'kyber_crystal' || key === 'astatine';
      if (style === 'storage full, one resource missing') {
        return [key, (mix[key] ?? 0) === 0 ? 0 : rare ? capacity * 0.3 : capacity];
      }
      const mined = (mix[key] ?? 0) * perHour * rng.nextFloat(1, rare ? 48 : 16);
      return [key, Math.round(Math.min(capacity, mined))];
    })
  );
}

function buildPlayer(stage: number, style: Style): ContractPlayer {
  const rng = new SeededRng(`contracts:${stage}:${style}`);
  const { level, perHour } = required(STAGES[stage], `stage ${stage}`);
  const buildings = buildingLevels(style, level, rng);
  const research = researchLevels(buildings, rng);
  const modifiers = researchModifiers(research);
  const income = style === 'raider with few miners' ? perHour * 0.12 : perHour;
  const mix = miningMix(style, research, rng);

  const colonies = style === 'colonies' ? Math.min(4, Math.floor(stage / 2)) : 0;
  const stationLevels = [
    buildings,
    ...Array.from({ length: colonies }, () =>
      buildingLevels('uneven buildings', Math.max(1, level - rng.nextInt(3, 7)), rng)
    ),
  ];
  const usedCrew = style === 'hangar full, mines one resource' ? 1 : rng.nextFloat(0.4, 0.95);
  const fleet: Record<string, number> = {};
  const stations = stationLevels.map((levels, index): ContractStation => {
    const crew = calculateCrewCapacity(levels.hangar, modifiers.crew);
    const ships = fleetOf(crew * usedCrew, MINER_SHARE[style] ?? 0.5, levels, research, rng);
    for (const [key, amount] of Object.entries(ships)) fleet[key] = (fleet[key] ?? 0) + amount;
    const capacity = calculateStorageCapacity(levels.warehouse, modifiers.storage);
    return {
      id: index === 0 ? 'home' : `colony-${index}`,
      buildings: levels,
      defenses: defenseLevels(style, levels, research, rng),
      stock: stockOf(style, capacity, income / stationLevels.length, mix, research, rng),
      freeCrew: Math.floor(crew * (1 - usedCrew)),
    };
  });

  return {
    influence: calculateInfluence({
      levels: stations.flatMap((station) => [
        ...buildingKeys.map((key) => ({ key, level: station.buildings[key] })),
        ...defenseUpgradeKeys.map((key) => ({ key, level: station.defenses[key] })),
      ]),
      research,
      spacecrafts: Object.entries(fleet).map(([key, amount]) => ({ key, amount })),
    }).total,
    stations,
    research,
    minedPerHour: Object.fromEntries(
      resourceKeys
        .filter((key) => (mix[key] ?? 0) > 0)
        .map((key) => [key, Math.round((mix[key] ?? 0) * income)])
    ),
    reachableReserves: Object.fromEntries(
      resourceKeys.map((key) => [key, Math.round(rng.nextFloat(0.02, 1) * 900_000)])
    ),
    fleet,
  };
}

/** Ten stages of growth in ten styles of play; the same hundred players every time. */
export const GENERATED_PLAYERS: Record<string, ContractPlayer> = Object.fromEntries(
  STAGES.flatMap(({ level }, stage) =>
    STYLES.map((style) => [`Level ${level} · ${style}`, buildPlayer(stage, style)])
  )
);
