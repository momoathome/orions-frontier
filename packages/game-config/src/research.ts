import {
  buildingKeys,
  entriesOf,
  isOneOf,
  required,
  researchKeys,
  type BuildingKey,
  type BuildingLevels,
  type RequirementBlocker,
  type Requirements,
  type ResearchCost,
  type ResearchDefinition,
  type ResearchKey,
  type ResearchLane,
  type ResearchLevels,
  type ResearchTier,
  type ResourceKey,
} from '@orions-frontier/shared';
import { defenseUpgrades } from './defense.js';
import { researchModifiers } from './research-effects.js';
import { spacecrafts } from './spacecrafts.js';

/**
 * Each tier opens with a Laboratory level; Tier 3 and 5 also need the matching spectral scan.
 * `price` is the level 1 total of a weight-1 research: hours of a reference player's income at the
 * tier's target time (docs/research-costs-plan.md). Kyber and Astatine come on top of it.
 * `minutes` is the level 1 duration; researches with several levels start at `repeatMinutes`.
 */
export const RESEARCH_TIERS: Record<
  ResearchTier,
  {
    requirements: Requirements;
    price: number;
    rare: Partial<Record<ResourceKey, number>>;
    minutes: number;
    repeatMinutes?: number;
  }
> = {
  1: { requirements: { buildings: { laboratory: 1 } }, price: 600, rare: {}, minutes: 10 },
  2: {
    requirements: { buildings: { laboratory: 3 } },
    price: 2_400,
    rare: {},
    minutes: 30,
    repeatMinutes: 20,
  },
  3: {
    requirements: { buildings: { laboratory: 5 }, research: { spectral_analysis: 1 } },
    price: 10_000,
    rare: {},
    minutes: 180,
  },
  4: {
    requirements: { buildings: { laboratory: 8 } },
    price: 56_000,
    rare: { kyber_crystal: 0.1 },
    minutes: 580,
    repeatMinutes: 360,
  },
  5: {
    requirements: { buildings: { laboratory: 11 }, research: { deep_spectral_analysis: 1 } },
    price: 224_000,
    rare: { kyber_crystal: 0.1, astatine: 0.05 },
    minutes: 1_400,
    repeatMinutes: 720,
  },
};

/** How each lane splits the price over the base resources: it pays mostly with what it uses. */
const LANE_PROFILES: Record<ResearchLane, Partial<Record<ResourceKey, number>>> = {
  extraction: { carbon: 0.5, titanium: 0.3, hydrogenium: 0.2 },
  sensors: { carbon: 0.2, titanium: 0.35, hydrogenium: 0.45 },
  engineering: { carbon: 0.45, titanium: 0.4, hydrogenium: 0.15 },
  military: { carbon: 0.25, titanium: 0.5, hydrogenium: 0.25 },
};

/** Price weight within a tier by what the research opens up; unlisted researches weigh 1. */
const COST_WEIGHTS: Partial<Record<ResearchKey, number>> = {
  colony_logistics: 2,
  research_network: 2,
  parallel_construction: 1.5,
  parallel_shipyards: 1.5,
  warp_drive: 1.25,
  auto_reroute: 0.75,
  signature_analysis: 0.75,
  autonomous_fleet: 0.75,
  linked_alliance_scanner: 0.5,
  frontier_charter: 0.5,
};

/** Durations grow by this factor per research level. */
const DURATION_FACTOR = 1.5;
/** Percent each level above 1 of the highest Laboratory takes off research time; others give half. */
export const LAB_SPEED_PER_LEVEL = 4;
/** All Laboratories together take at most this percent off research time. */
export const LAB_SPEED_CAP = 85;
/** Every Laboratory but the highest adds a research slot from this level. */
export const LAB_SLOT_LEVEL = 8;

/** Levels 2–5 each need the same level of `key`; level 1 sits in the research's requirements. */
const risesWith = (key: ResearchKey): Record<string, Requirements> =>
  Object.fromEntries([2, 3, 4, 5].map((level) => [level, { research: { [key]: level } }]));

export const researchDefinitions: ResearchDefinition[] = [
  // Extraction
  {
    key: 'extraction_algorithms',
    name: 'Extraction Algorithms',
    description: 'Raises the mining rate of miners and salvagers.',
    lane: 'extraction',
    tier: 1,
    kind: 'stat',
    maxLevel: 5,
    requirements: {},
    effect: { label: 'Mining rate', perLevel: 10, format: 'percent' },
  },
  {
    key: 'cargo_compression',
    name: 'Cargo Compression',
    description: 'Raises the cargo capacity of every ship, for mining, salvage and loot.',
    lane: 'extraction',
    tier: 1,
    kind: 'stat',
    maxLevel: 5,
    requirements: {},
    effect: { label: 'Cargo', perLevel: 10, format: 'percent' },
  },
  {
    key: 'hardened_storage',
    name: 'Hardened Storage',
    description: 'Raises the storage of every warehouse and the stock raiders cannot loot.',
    lane: 'extraction',
    tier: 2,
    kind: 'stat',
    maxLevel: 5,
    requirements: { research: { cargo_compression: 1 }, buildings: { warehouse: 3 } },
    effect: { label: 'Storage', perLevel: 20, format: 'percent' },
  },
  {
    key: 'auto_reroute',
    name: 'Autonomous Rerouting',
    description:
      'When an asteroid runs dry, its miners fly on to the nearest visible asteroid with the same resource.',
    lane: 'extraction',
    tier: 3,
    kind: 'capability',
    maxLevel: 1,
    requirements: { research: { extraction_algorithms: 2, sensor_arrays: 1 } },
    effect: null,
  },
  {
    key: 'smart_mining',
    name: 'Smart Miners',
    description:
      'Miners leave veins alone whose resource is full at the station and fill up from the others. When every vein is full, they come home.',
    lane: 'extraction',
    tier: 3,
    kind: 'capability',
    maxLevel: 1,
    requirements: { research: { extraction_algorithms: 2, hardened_storage: 1 } },
    effect: null,
  },
  {
    key: 'deep_core_drilling',
    name: 'Deep Core Drilling',
    description: 'Deliveries carry more than the asteroid loses.',
    lane: 'extraction',
    tier: 4,
    kind: 'stat',
    maxLevel: 5,
    requirements: { research: { extraction_algorithms: 3, cargo_compression: 2 } },
    effect: { label: 'Yield', perLevel: 6, format: 'percent' },
  },
  {
    key: 'autonomous_fleet',
    name: 'Autonomous Mining Fleet',
    description:
      'New miners and miners without a rerouting target pick the best visible asteroid on their own.',
    lane: 'extraction',
    tier: 5,
    kind: 'capability',
    maxLevel: 1,
    requirements: { research: { auto_reroute: 1, deep_core_drilling: 3 } },
    effect: null,
  },

  // Navigation & Sensors
  {
    key: 'ion_propulsion',
    name: 'Ion Propulsion',
    description: 'Raises the speed of all ships on every trip.',
    lane: 'sensors',
    tier: 1,
    kind: 'stat',
    maxLevel: 5,
    requirements: {},
    effect: { label: 'Speed', perLevel: 10, format: 'percent' },
  },
  {
    key: 'sensor_arrays',
    name: 'Sensor Arrays',
    description: 'Extends the range of every station scanner.',
    lane: 'sensors',
    tier: 1,
    kind: 'stat',
    maxLevel: 5,
    requirements: {},
    effect: { label: 'Scan range', perLevel: 10, format: 'percent' },
  },
  {
    key: 'spectral_analysis',
    name: 'Spectral Analysis',
    description: 'Kyber Crystal deposits show up in scans and can be mined. Opens Tier 3.',
    lane: 'sensors',
    tier: 2,
    kind: 'capability',
    maxLevel: 1,
    requirements: { research: { sensor_arrays: 1 }, buildings: { scanner: 5 } },
    effect: null,
  },
  {
    key: 'long_range_survey',
    name: 'Long-Range Survey',
    description: 'Allows expeditions into unexplored sectors.',
    lane: 'sensors',
    tier: 2,
    kind: 'capability',
    maxLevel: 1,
    requirements: { research: { ion_propulsion: 1, sensor_arrays: 1 } },
    effect: null,
  },
  {
    key: 'signature_analysis',
    name: 'Signature Analysis',
    description: 'Incoming hostile fleets reveal their composition and origin.',
    lane: 'sensors',
    tier: 3,
    kind: 'capability',
    maxLevel: 1,
    requirements: { research: { sensor_arrays: 2 }, buildings: { scanner: 5 } },
    effect: null,
  },
  {
    key: 'linked_alliance_scanner',
    name: 'Linked Alliance Scanner',
    description: 'Taps into the scanners of every alliance member: you see what they scan.',
    lane: 'sensors',
    tier: 3,
    kind: 'capability',
    maxLevel: 1,
    requirements: { research: { sensor_arrays: 2 }, buildings: { scanner: 4 } },
    effect: null,
  },
  {
    key: 'warp_drive',
    name: 'Warp Drive',
    description: 'Ships may warp at departure: half the flight time for Hydrogenium.',
    lane: 'sensors',
    tier: 4,
    kind: 'capability',
    maxLevel: 1,
    requirements: { research: { long_range_survey: 1, ion_propulsion: 3 } },
    effect: null,
  },
  {
    key: 'colony_logistics',
    name: 'Colony Logistics',
    description:
      'Opens colonies and the Settler: up to 2 colonies besides the home station. Freighters move resources between your stations, from Logistics.',
    lane: 'sensors',
    tier: 3,
    kind: 'capability',
    maxLevel: 1,
    requirements: {
      research: { long_range_survey: 1, ion_propulsion: 2 },
      buildings: { core: 5 },
    },
    effect: { label: 'Colonies', perLevel: 2, format: 'count' },
  },
  {
    key: 'deep_spectral_analysis',
    name: 'Deep Spectral Analysis',
    description: 'Astatine deposits show up in scans and can be mined. Opens Tier 5.',
    lane: 'sensors',
    tier: 4,
    kind: 'capability',
    maxLevel: 1,
    requirements: {
      research: { spectral_analysis: 1, sensor_arrays: 3 },
      buildings: { scanner: 7 },
    },
    effect: null,
  },
  {
    key: 'frontier_charter',
    name: 'Frontier Charter',
    description: 'Each level adds one extra colony slot.',
    lane: 'sensors',
    tier: 5,
    kind: 'stat',
    maxLevel: 8,
    requirements: { research: { colony_logistics: 1, deep_spectral_analysis: 1 } },
    effect: { label: 'Colonies', perLevel: 1, format: 'count' },
  },

  // Engineering
  {
    key: 'construction_robotics',
    name: 'Construction Robotics',
    description: 'Shortens building and defense upgrades, on top of the Core.',
    lane: 'engineering',
    tier: 1,
    kind: 'stat',
    maxLevel: 5,
    requirements: {},
    effect: { label: 'Upgrade time', perLevel: 6, format: 'percent_less' },
  },
  {
    key: 'fabrication_lines',
    name: 'Fabrication Lines',
    description: 'Shortens spacecraft construction, on top of the Shipyard.',
    lane: 'engineering',
    tier: 2,
    kind: 'stat',
    maxLevel: 5,
    requirements: { research: { construction_robotics: 1 }, buildings: { shipyard: 3 } },
    levelRequirements: risesWith('construction_robotics'),
    effect: { label: 'Ship build time', perLevel: 6, format: 'percent_less' },
  },
  {
    key: 'parallel_shipyards',
    name: 'Parallel Shipyards',
    description: 'Each level adds a production slot, so the shipyard builds more orders at once.',
    lane: 'engineering',
    tier: 2,
    kind: 'capability',
    maxLevel: 2,
    requirements: { research: { construction_robotics: 1 }, buildings: { shipyard: 5 } },
    levelRequirements: {
      2: { research: { construction_robotics: 2 }, buildings: { shipyard: 10 } },
    },
    effect: { label: 'Production slots', perLevel: 1, format: 'count' },
  },
  {
    key: 'parallel_construction',
    name: 'Parallel Construction',
    description: 'Each level adds a build slot, so more building or defense upgrades run at once.',
    lane: 'engineering',
    tier: 3,
    kind: 'capability',
    maxLevel: 2,
    requirements: { research: { construction_robotics: 2 }, buildings: { core: 6 } },
    levelRequirements: { 2: { buildings: { core: 12 } } },
    effect: { label: 'Build slots', perLevel: 1, format: 'count' },
  },
  {
    key: 'research_network',
    name: 'Research Network',
    description: 'Adds a second research slot.',
    lane: 'engineering',
    tier: 3,
    kind: 'capability',
    maxLevel: 1,
    requirements: { research: { construction_robotics: 3 }, buildings: { laboratory: 6 } },
    effect: { label: 'Research slots', perLevel: 1, format: 'count' },
  },
  {
    key: 'prefab_colonies',
    name: 'Prefab Colonies',
    description: 'New colonies start with every building at level 5 instead of 1.',
    lane: 'engineering',
    tier: 4,
    kind: 'capability',
    maxLevel: 1,
    requirements: { research: { colony_logistics: 1, construction_robotics: 3 } },
    effect: null,
  },
  {
    key: 'nanite_assembly',
    name: 'Nanite Assembly',
    description: 'Lowers the cost of building upgrades.',
    lane: 'engineering',
    tier: 5,
    kind: 'stat',
    maxLevel: 5,
    requirements: { research: { parallel_construction: 1, construction_robotics: 4 } },
    effect: { label: 'Building cost', perLevel: 5, format: 'percent_less' },
  },

  // Military
  {
    key: 'weapons',
    name: 'Weapons Technology',
    description: 'Raises the attack of all ships.',
    lane: 'military',
    tier: 1,
    kind: 'stat',
    maxLevel: 5,
    requirements: {},
    effect: { label: 'Ship attack', perLevel: 10, format: 'percent' },
  },
  {
    key: 'armor',
    name: 'Armor Technology',
    description: 'Raises the defense of all ships.',
    lane: 'military',
    tier: 1,
    kind: 'stat',
    maxLevel: 5,
    requirements: {},
    effect: { label: 'Ship defense', perLevel: 10, format: 'percent' },
  },
  {
    key: 'shields',
    name: 'Shield Technology',
    description: 'Raises the defense value of every station.',
    lane: 'military',
    tier: 2,
    kind: 'stat',
    maxLevel: 5,
    requirements: { research: { armor: 1 } },
    levelRequirements: risesWith('armor'),
    effect: { label: 'Station defense', perLevel: 20, format: 'percent' },
  },
  {
    key: 'damage_control',
    name: 'Damage Control',
    description: 'Bombers do less damage to the buildings and defense of every station.',
    lane: 'military',
    tier: 3,
    kind: 'capability',
    maxLevel: 1,
    requirements: { research: { shields: 2 } },
    effect: { label: 'Bomber damage taken', perLevel: 20, format: 'percent_less' },
  },
  {
    key: 'point_defense',
    name: 'Point Defense',
    description:
      'After a lost battle, stations with at least one defense upgrade shoot down a quarter of the surviving bombers, rounded up, before they hit.',
    lane: 'military',
    tier: 4,
    kind: 'capability',
    maxLevel: 1,
    requirements: { research: { damage_control: 1 } },
    effect: { label: 'Bombers shot down', perLevel: 25, format: 'percent' },
  },
  {
    key: 'fleet_coordination',
    name: 'Fleet Coordination',
    description: 'Raises the crew slots of every Dock and Hangar.',
    lane: 'military',
    tier: 4,
    kind: 'stat',
    maxLevel: 5,
    requirements: { research: { weapons: 3, armor: 3, shields: 2 } },
    effect: { label: 'Crew slots', perLevel: 5, format: 'percent' },
  },
  {
    key: 'capital_hulls',
    name: 'Capital Hulls',
    description:
      'Opens capital ships: level I the Ares and Nova, level II (Laboratory 11) the Horus and Reaper.',
    lane: 'military',
    tier: 4,
    kind: 'capability',
    maxLevel: 2,
    // Level II waits for the Tier 5 laboratory, so the Horus and Reaper stay late-game goals.
    requirements: { research: { armor: 3, fabrication_lines: 2 } },
    levelRequirements: { 2: { buildings: { laboratory: 11 } } },
    effect: null,
  },
  {
    key: 'siege_doctrine',
    name: 'Siege Doctrine',
    description: 'Surviving bombers do more damage to buildings and the station defense.',
    lane: 'military',
    tier: 5,
    kind: 'stat',
    maxLevel: 5,
    requirements: { research: { weapons: 4, damage_control: 1 } },
    effect: { label: 'Bomber damage', perLevel: 10, format: 'percent' },
  },
];

export const getResearchDefinition = (key: string): ResearchDefinition | undefined =>
  researchDefinitions.find((definition) => definition.key === key);

const requireResearchDefinition = (key: ResearchKey): ResearchDefinition =>
  required(getResearchDefinition(key), `research ${key}`);

export const isResearchKey = (key: string): key is ResearchKey => isOneOf(researchKeys, key);

/** Nanite Assembly grows slower, so every level pays off with home plus 2–4 built-up colonies. */
const COST_GROWTH: Partial<Record<ResearchKey, number>> = { nanite_assembly: 1.3 };

/**
 * Stat lines grow ×1.8 per level up to Tier 3 and by √2 in Tier 4–5, so their long tail still
 * fits the storage; capabilities with a level II cost 4× for it.
 */
const costGrowth = ({ key, kind, tier }: ResearchDefinition): number =>
  COST_GROWTH[key] ?? (kind === 'stat' ? (tier <= 3 ? 1.8 : Math.SQRT2) : 4);

const roundToTens = (amount: number) => Math.round(amount / 10) * 10;

/** Tier price × weight × growth, split by the lane profile; Kyber and Astatine on top from Tier 4. */
export function calculateResearchCost(key: ResearchKey, level: number): ResearchCost[] {
  const definition = requireResearchDefinition(key);
  const tier = RESEARCH_TIERS[definition.tier];
  const total = tier.price * (COST_WEIGHTS[key] ?? 1) * costGrowth(definition) ** (level - 1);
  return [...entriesOf(LANE_PROFILES[definition.lane]), ...entriesOf(tier.rare)].map(
    ([resourceKey, share]) => ({ resourceKey, amount: roundToTens(total * share) })
  );
}

/**
 * What the Laboratories of the account's active stations add up to: the highest takes 4% off
 * research time per level above 1, every other one 2%, together at most 85%; every other one from
 * level 8 adds a research slot.
 */
export function laboratoryBonus(laboratories: readonly number[]): { speed: number; slots: number } {
  const [highest = 0, ...others] = [...laboratories].sort((a, b) => b - a);
  const above1 = (level: number) => Math.max(0, level - 1);
  const speed =
    above1(highest) * LAB_SPEED_PER_LEVEL +
    others.reduce((sum, level) => sum + (above1(level) * LAB_SPEED_PER_LEVEL) / 2, 0);
  return {
    speed: Math.min(LAB_SPEED_CAP, speed),
    slots: others.filter((level) => level >= LAB_SLOT_LEVEL).length,
  };
}

/** Research slots: one, Research Network, and the extra Laboratories. */
export const calculateResearchSlots = (
  research: ResearchLevels,
  laboratories: readonly number[]
): number => researchModifiers(research).researchSlots + laboratoryBonus(laboratories).slots;

/**
 * Research time in seconds: the tier's minutes (`repeatMinutes` for several levels), ×1.5 per
 * level, minus the Laboratories' bonus (`laboratories`: their levels at the account's stations).
 */
export function calculateResearchDuration(
  key: ResearchKey,
  level: number,
  laboratories: readonly number[]
): number {
  const definition = requireResearchDefinition(key);
  const tier = RESEARCH_TIERS[definition.tier];
  const base = ((definition.maxLevel > 1 ? tier.repeatMinutes : undefined) ?? tier.minutes) * 60;
  const labFactor = 1 - laboratoryBonus(laboratories).speed / 100;
  return Math.round(base * DURATION_FACTOR ** (level - 1) * labFactor);
}

const mergeLevels = <K extends string>(
  ...maps: (Partial<Record<K, number>> | undefined)[]
): Partial<Record<K, number>> => {
  const merged: Partial<Record<K, number>> = {};
  for (const map of maps) {
    for (const [key, level] of entriesOf(map ?? {})) {
      merged[key] = Math.max(merged[key] ?? 0, level);
    }
  }
  return merged;
};

/** Tier gate plus the research's own requirements for that level. */
export function researchRequirements(key: ResearchKey, level: number): Requirements {
  const definition = requireResearchDefinition(key);
  const parts = [RESEARCH_TIERS[definition.tier].requirements, definition.requirements];
  for (let target = 2; target <= level; target++) {
    const extra = definition.levelRequirements?.[target];
    if (extra) parts.push(extra);
  }
  return {
    research: mergeLevels(...parts.map((part) => part.research)),
    buildings: mergeLevels(...parts.map((part) => part.buildings)),
  };
}

/** Missing research and building levels; empty when the requirements are met. */
export function requirementBlockers(
  requirements: Requirements,
  research: ResearchLevels,
  buildings: BuildingLevels
): RequirementBlocker[] {
  const blockers: RequirementBlocker[] = [];
  for (const key of buildingKeys) {
    const level = requirements.buildings?.[key];
    const current = buildings[key] ?? 0;
    if (level !== undefined && current < level) {
      blockers.push({ type: 'building', key, level, current });
    }
  }
  for (const key of researchKeys) {
    const level = requirements.research?.[key];
    const current = research[key] ?? 0;
    if (level !== undefined && current < level) {
      blockers.push({ type: 'research', key, level, current });
    }
  }
  return blockers;
}

/**
 * Why the next level of a research cannot start. Building levels are the account's highest
 * across its active stations; the Laboratory also caps every research level.
 */
export function researchBlockers(
  key: ResearchKey,
  research: ResearchLevels,
  highestBuildings: BuildingLevels
): RequirementBlocker[] {
  const next = (research[key] ?? 0) + 1;
  if (next > requireResearchDefinition(key).maxLevel) return [{ type: 'maxed' }];
  const blockers = requirementBlockers(researchRequirements(key, next), research, highestBuildings);
  const laboratory = highestBuildings.laboratory ?? 0;
  if (next > laboratory) blockers.push({ type: 'lab_cap', level: next, current: laboratory });
  return blockers;
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

/** What each level of a building opens up, for the building's level overview. */
export function unlocksByBuildingLevel(building: BuildingKey): Record<number, string[]> {
  const unlocks: Record<number, string[]> = {};
  const add = (requirements: Requirements, name: string) => {
    const level = requirements.buildings?.[building];
    if (level !== undefined) (unlocks[level] ??= []).push(name);
  };
  for (const [tier, gate] of Object.entries(RESEARCH_TIERS)) {
    add(gate.requirements, `Tier ${tier} research`);
  }
  for (const definition of researchDefinitions) {
    add(definition.requirements, definition.name);
    for (const [level, extra] of Object.entries(definition.levelRequirements ?? {})) {
      add(extra, `${definition.name} ${ROMAN[Number(level)] ?? level}`);
    }
  }
  for (const spacecraft of spacecrafts) add(spacecraft.requirements, spacecraft.name);
  for (const upgrade of defenseUpgrades) add(upgrade.requirements, upgrade.name);
  return unlocks;
}
