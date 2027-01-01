import {
  defenseUpgrades,
  getResearchDefinition,
  RESEARCH_TIERS,
  researchDefinitions,
  researchModifiers,
  researchRequirements,
  resources,
  spacecrafts,
  type DefenseUpgradeSeedDefinition,
  type SpacecraftSeedDefinition,
} from '@orions-frontier/game-config';
import {
  entriesOf,
  type Requirements,
  type ResearchKey,
  type ResearchLane,
  type ResearchTier,
} from '@orions-frontier/shared';

// Columns are tiers, bands are lanes; the graph is laid out once in content pixels.
export const NODE_WIDTH = 196;
export const NODE_HEIGHT = 48;
const COLUMN_WIDTH = 248;
const GUTTER = 24;
/** Room for a tier's two-line requirement. */
const HEADER_HEIGHT = 72;
const BAND_TITLE = 28;
/** Room below each node for the unit badges that hang off its bottom edge. */
const ROW_HEIGHT = 68;
const BAND_PAD = 4;
/** Wires keep this far apart where several share a gutter between two columns. */
const WIRE_STEP = 6;
const WIRE_INSET = 10;

export const LANES: { key: ResearchLane; label: string; color: string }[] = [
  { key: 'extraction', label: 'Extraction', color: '#e3a94f' },
  { key: 'sensors', label: 'Navigation and Sensors', color: '#4fc3e8' },
  { key: 'engineering', label: 'Engineering', color: '#70cf8f' },
  { key: 'military', label: 'Military', color: '#e46a5e' },
];
export const TIERS: ResearchTier[] = [1, 2, 3, 4, 5];

/** Row inside the lane band, chosen so prerequisite edges cross as little as possible. */
const LANE_ROW: Record<ResearchKey, 0 | 1 | 2 | 3> = {
  extraction_algorithms: 0,
  cargo_compression: 1,
  hardened_storage: 0,
  auto_reroute: 0,
  smart_mining: 1,
  deep_core_drilling: 1,
  autonomous_fleet: 0,
  ion_propulsion: 0,
  sensor_arrays: 1,
  long_range_survey: 0,
  spectral_analysis: 1,
  colony_logistics: 0,
  signature_analysis: 1,
  linked_alliance_scanner: 2,
  warp_drive: 0,
  deep_spectral_analysis: 1,
  frontier_charter: 0,
  construction_robotics: 0,
  fabrication_lines: 1,
  parallel_shipyards: 0,
  parallel_construction: 0,
  research_network: 1,
  prefab_colonies: 0,
  nanite_assembly: 0,
  weapons: 0,
  armor: 1,
  shields: 1,
  damage_control: 1,
  structural_reinforcement: 1,
  fleet_coordination: 0,
  capital_hulls: 2,
  siege_doctrine: 0,
};

export const columnX = (tier: number) => GUTTER + (tier - 1) * COLUMN_WIDTH;

export type Leaf =
  | {
      id: string;
      lane: ResearchLane;
      kind: 'ship';
      name: string;
      requirements: Requirements;
      ship: SpacecraftSeedDefinition;
    }
  | {
      id: string;
      lane: ResearchLane;
      kind: 'defense';
      name: string;
      requirements: Requirements;
      upgrade: DefenseUpgradeSeedDefinition;
    };

// Miners, salvagers and freighters sit in Extraction, combat ships and defenses in Military.
export const leaves: Leaf[] = [
  ...spacecrafts.map((ship): Leaf => ({
    id: `ship:${ship.key}`,
    lane: ['miner', 'salvager', 'transport'].includes(ship.role) ? 'extraction' : 'military',
    kind: 'ship',
    name: ship.name,
    requirements: ship.requirements,
    ship,
  })),
  ...defenseUpgrades.map((upgrade): Leaf => ({
    id: `defense:${upgrade.key}`,
    lane: 'military',
    kind: 'defense',
    name: upgrade.name,
    requirements: upgrade.requirements,
    upgrade,
  })),
];

/** Units without research requirements (Mole, Armor Plating) are no step in the tree. */
const treeLeaves = leaves.filter(
  (leaf) => Object.keys(leaf.requirements.research ?? {}).length > 0
);

/**
 * Each unit shows as a badge on the research that opens it last: the latest tier, then the
 * highest level. Hauler needs Cargo Compression 2 and Colony Logistics, so it sits on the latter.
 */
export const unlocks = new Map<ResearchKey, { leaf: Leaf; level: number }[]>();
for (const leaf of treeLeaves) {
  const [key, level] = entriesOf(leaf.requirements.research ?? {}).reduce((best, entry) => {
    const tier = (key: ResearchKey) => getResearchDefinition(key)?.tier ?? 1;
    return tier(entry[0]) * 10 + entry[1] > tier(best[0]) * 10 + best[1] ? entry : best;
  });
  unlocks.set(key, [...(unlocks.get(key) ?? []), { leaf, level }]);
}

/** Resources that show up in scans once this research is done. */
export const revealedResources = (key: ResearchKey) => {
  const before = researchModifiers({}).visibleResources;
  return researchModifiers({ [key]: 1 })
    .visibleResources.filter((resource) => !before.includes(resource))
    .map((resource) => resources[resource]);
};

export interface NodeBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Band {
  lane: (typeof LANES)[number];
  top: number;
  height: number;
}

export type Point = [number, number];

/** Every research prerequisite of the tree, as `from` needed at `level` by `to`. */
export const prerequisites = researchDefinitions.flatMap((definition) =>
  entriesOf(definition.requirements.research ?? {}).map(([from, level]) => ({
    from,
    to: definition.key,
    level,
  }))
);
const definitionOf = (key: ResearchKey) => getResearchDefinition(key);

export const boxes = new Map<string, NodeBox>();
export const bands: Band[] = [];
let bandTop = HEADER_HEIGHT;
for (const lane of LANES) {
  const inLane = researchDefinitions.filter((definition) => definition.lane === lane.key);
  for (const definition of inLane) {
    boxes.set(definition.key, {
      x: columnX(definition.tier),
      y: bandTop + BAND_TITLE + LANE_ROW[definition.key] * ROW_HEIGHT,
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
    });
  }
  const rows = Math.max(2, ...inLane.map((definition) => LANE_ROW[definition.key] + 1));
  const height = BAND_TITLE + rows * ROW_HEIGHT + BAND_PAD;
  bands.push({ lane, top: bandTop, height });
  bandTop += height;
}

export const CONTENT_WIDTH = columnX(TIERS.length) + NODE_WIDTH + GUTTER;
export const CONTENT_HEIGHT = bandTop;

/**
 * Wires for the few prerequisites on show at a time. A wire into the next column turns in the
 * gutter left of its target; a longer one climbs in the source's gutter to the gap above the
 * target's row first, so it never runs through a node. Wires sharing a gutter keep apart.
 */
export function wireRouter() {
  const slots = new Map<string, number>();
  const takeSlot = (key: string) => {
    const slot = slots.get(key) ?? 0;
    slots.set(key, slot + 1);
    return slot * WIRE_STEP;
  };
  return (from: ResearchKey, to: ResearchKey): Point[] | null => {
    const a = boxes.get(from);
    const b = boxes.get(to);
    const fromDef = definitionOf(from);
    const toDef = definitionOf(to);
    if (!a || !b || !fromDef || !toDef) return null;
    const startX = a.x + a.width;
    const startY = a.y + a.height / 2;
    const endY = b.y + b.height / 2;
    const riserX = b.x - WIRE_INSET - takeSlot(`in:${toDef.tier}`);
    if (toDef.tier === fromDef.tier + 1) {
      return [
        [startX, startY],
        [riserX, startY],
        [riserX, endY],
        [b.x, endY],
      ];
    }
    const outX = startX + WIRE_INSET + takeSlot(`out:${fromDef.tier}`);
    // Just above the target, below the unit badges of the row over it.
    const gapY = b.y - 3;
    return [
      [startX, startY],
      [outX, startY],
      [outX, gapY],
      [riserX, gapY],
      [riserX, endY],
      [b.x, endY],
    ];
  };
}

/** Every research `level` of a node needs before it, tier gates included, with the level asked. */
export function prerequisiteLevels(key: string, level = 1): Map<ResearchKey, number> {
  const needed = new Map<ResearchKey, number>();
  const visit = (requirements: Requirements | undefined) => {
    for (const [from, level] of entriesOf(requirements?.research ?? {})) {
      if ((needed.get(from) ?? 0) >= level) continue;
      needed.set(from, level);
      visit(researchRequirements(from, level));
    }
  };
  const definition = getResearchDefinition(key);
  visit(
    definition
      ? researchRequirements(definition.key, level)
      : leaves.find((entry) => entry.id === key)?.requirements
  );
  return needed;
}

/** Every research that needs this one, directly or further down the tree. */
export function dependents(key: string): Set<ResearchKey> {
  const found = new Set<ResearchKey>();
  const visit = (from: string) => {
    for (const edge of prerequisites) {
      if (edge.from !== from || found.has(edge.to)) continue;
      found.add(edge.to);
      visit(edge.to);
    }
  };
  visit(key);
  return found;
}

/** "Laboratory 5, Spectral Analysis" under each tier heading. */
export const tierGate = (tier: ResearchTier) => {
  const { buildings, research } = RESEARCH_TIERS[tier].requirements;
  return [
    ...(buildings?.laboratory ? [`Laboratory ${buildings.laboratory}`] : []),
    ...entriesOf(research ?? {}).map(([key]) => getResearchDefinition(key)?.name ?? key),
  ].join(', ');
};
