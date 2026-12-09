import {
  defenseUpgrades,
  getResearchDefinition,
  RESEARCH_TIERS,
  researchDefinitions,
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
export const NODE_WIDTH = 184;
export const NODE_HEIGHT = 54;
const COLUMN_WIDTH = 236;
const GUTTER = 24;
const HEADER_HEIGHT = 64;
const BAND_TITLE = 28;
/** Room below each node for the unit badges that hang off its bottom edge. */
const ROW_HEIGHT = 80;
const BAND_PAD = 14;
/** Rails run below the node rows of their band, one track each. */
const RAIL_GAP = 10;
const RAIL_STEP = 18;
/** Wires keep this far apart where several share a gutter between two columns. */
const WIRE_STEP = 7;
const WIRE_INSET = 9;
const TICK_STEP = 17;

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

type Point = [number, number];
/** A prerequisite as a wire of straight segments. */
export interface Edge {
  from: ResearchKey;
  to: ResearchKey;
  level: number;
  points: Point[];
}
/** The level a rail asks for, on the corner where it turns into the research that needs it. */
export interface RailTick {
  from: ResearchKey;
  to: ResearchKey;
  level: number;
  x: number;
  y: number;
}

const prerequisites = researchDefinitions.flatMap((definition) =>
  entriesOf(definition.requirements.research ?? {}).map(([from, level]) => ({
    from,
    to: definition.key,
    level,
  }))
);
const definitionOf = (key: ResearchKey) => getResearchDefinition(key);

/**
 * A prerequisite in the same lane that skips a tier or asks for a later level runs on the source's
 * rail: out of the source, down to its track below the band, along it, and up into the target.
 * That turns the long curves from Tier 1 into short, readable steps.
 */
const onRail = (edge: (typeof prerequisites)[number]) => {
  const from = definitionOf(edge.from);
  const to = definitionOf(edge.to);
  return !!from && !!to && from.lane === to.lane && (edge.level > 1 || to.tier - from.tier > 1);
};
const railSources = [...new Set(prerequisites.filter(onRail).map((edge) => edge.from))];

export const boxes = new Map<string, NodeBox>();
export const bands: Band[] = [];
export const edges: Edge[] = [];
export const ticks: RailTick[] = [];
const centerY = (box: NodeBox) => box.y + box.height / 2;
const right = (box: NodeBox) => box.x + box.width;

// Wires that share the gutter left of a column take the next free slot, so they never overlap.
const slots = new Map<string, number>();
const takeSlot = (key: string) => {
  const slot = slots.get(key) ?? 0;
  slots.set(key, slot + 1);
  return slot;
};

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
  const trackTop =
    bandTop + BAND_TITLE + rows * ROW_HEIGHT + RAIL_GAP - (ROW_HEIGHT - NODE_HEIGHT) / 2;
  // Rails that start further right lie higher, so no rail climbs across another one's start.
  const rails = railSources
    .filter((key) => definitionOf(key)?.lane === lane.key)
    .sort(
      (a, b) =>
        (definitionOf(b)?.tier ?? 0) - (definitionOf(a)?.tier ?? 0) || LANE_ROW[a] - LANE_ROW[b]
    );
  rails.forEach((source, index) => {
    const from = boxes.get(source);
    if (!from) return;
    const trackY = trackTop + index * RAIL_STEP;
    const tier = definitionOf(source)?.tier ?? 1;
    const outX = right(from) + WIRE_INSET + takeSlot(`out:${lane.key}:${tier}`) * WIRE_STEP;
    const risers = new Map<number, number>();
    for (const edge of prerequisites.filter((e) => e.from === source && onRail(e))) {
      const to = boxes.get(edge.to);
      const toTier = definitionOf(edge.to)?.tier ?? 1;
      if (!to) continue;
      // One riser per column; a second target in that column branches off it.
      const x =
        risers.get(toTier) ??
        columnX(toTier) - WIRE_INSET - takeSlot(`in:${lane.key}:${toTier}`) * WIRE_STEP;
      risers.set(toTier, x);
      if (edge.level > 1) {
        // Several labels into one research step down their own risers, so they never overlap.
        const below = ticks.filter((tick) => tick.to === edge.to).length * TICK_STEP;
        ticks.push({ from: source, to: edge.to, level: edge.level, x, y: centerY(to) + below });
      }
      edges.push({
        ...edge,
        points: [
          [right(from), centerY(from)],
          [outX, centerY(from)],
          [outX, trackY],
          [x, trackY],
          [x, centerY(to)],
          [to.x, centerY(to)],
        ],
      });
    }
  });
  const bottom =
    rails.length > 0
      ? trackTop - bandTop + rails.length * RAIL_STEP
      : BAND_TITLE + rows * ROW_HEIGHT;
  bands.push({ lane, top: bandTop, height: bottom + BAND_PAD });
  bandTop += bottom + BAND_PAD;
}

// The rest: neighbouring tiers in one lane, and the few links between lanes. They turn in the
// gutter left of the target; a link between lanes first climbs in the source's gutter to the gap
// above the target's row, so it never runs through a node.
for (const edge of prerequisites.filter((e) => !onRail(e))) {
  const from = boxes.get(edge.from);
  const to = boxes.get(edge.to);
  const fromDef = definitionOf(edge.from);
  const toDef = definitionOf(edge.to);
  if (!from || !to || !fromDef || !toDef) continue;
  const inX =
    columnX(toDef.tier) - WIRE_INSET - takeSlot(`in:${toDef.lane}:${toDef.tier}`) * WIRE_STEP;
  if (fromDef.lane === toDef.lane) {
    edges.push({
      ...edge,
      points: [
        [right(from), centerY(from)],
        [inX, centerY(from)],
        [inX, centerY(to)],
        [to.x, centerY(to)],
      ],
    });
    continue;
  }
  const outX =
    right(from) + WIRE_INSET + takeSlot(`out:${fromDef.lane}:${fromDef.tier}`) * WIRE_STEP;
  // Just above the target, below the unit badges of the row over it.
  const gapY = to.y - 4;
  edges.push({
    ...edge,
    points: [
      [right(from), centerY(from)],
      [outX, centerY(from)],
      [outX, gapY],
      [inX, gapY],
      [inX, centerY(to)],
      [to.x, centerY(to)],
    ],
  });
}

export const CONTENT_WIDTH = columnX(TIERS.length) + NODE_WIDTH + GUTTER;
export const CONTENT_HEIGHT = bandTop;

/** Every research a node needs before it, tier gates included, with the level each asks for. */
export function prerequisiteLevels(key: string): Map<ResearchKey, number> {
  const needed = new Map<ResearchKey, number>();
  const visit = (requirements: Requirements | undefined) => {
    for (const [from, level] of entriesOf(requirements?.research ?? {})) {
      if ((needed.get(from) ?? 0) >= level) continue;
      needed.set(from, level);
      visit(definitionOf(from)?.requirements);
      visit(tierRequirements(from));
    }
  };
  const definition = researchDefinitions.find((entry) => entry.key === key);
  const leaf = leaves.find((entry) => entry.id === key);
  visit(definition?.requirements ?? leaf?.requirements);
  if (definition) visit(RESEARCH_TIERS[definition.tier].requirements);
  return needed;
}
const tierRequirements = (key: ResearchKey) => {
  const tier = definitionOf(key)?.tier;
  return tier ? RESEARCH_TIERS[tier].requirements : undefined;
};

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
