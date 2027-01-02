import {
  required,
  type CrewBuilding,
  type SpacecraftRole,
  type SpacecraftDefinitionCost,
  type Requirements,
  type ResourceMap,
  type AsteroidKind,
  type AsteroidSize,
  type FleetFormation,
  type FleetSizeClass,
} from '@orions-frontier/shared';

export interface SpacecraftSeedDefinition {
  key: string;
  name: string;
  description: string;
  role: SpacecraftRole;
  image: string;
  attack: number;
  defense: number;
  cargo: number;
  speed: number;
  miningRate: number;
  buildTime: number;
  crew: number;
  /** Where its crew lives, from the role. */
  crewBuilding: CrewBuilding;
  /** Research and station buildings needed before the first one can be built. */
  requirements: Requirements;
  costs: SpacecraftDefinitionCost[];
}

/** The one rule for which building houses a ship's crew: warships the Hangar, all others the Dock. */
const crewBuildingOf = (role: SpacecraftRole): CrewBuilding =>
  role === 'fighter' || role === 'bomber' ? 'hangar' : 'dock';

const definitions: Omit<SpacecraftSeedDefinition, 'crewBuilding'>[] = [
  {
    key: 'merlin',
    name: 'Merlin',
    description: 'Fast and agile interceptor optimized for hit-and-run attacks.',
    role: 'fighter',
    image: '/assets/spacecrafts/merlin.webp',
    attack: 15,
    defense: 8,
    cargo: 100,
    speed: 120,
    miningRate: 0,
    buildTime: 30,
    crew: 1,
    requirements: { research: { weapons: 1 }, buildings: { shipyard: 2 } },
    costs: [
      { resourceKey: 'carbon', amount: 120 },
      { resourceKey: 'titanium', amount: 80 },
    ],
  },
  {
    key: 'comet',
    name: 'Comet',
    description: 'Balanced interceptor with high speed and solid firepower.',
    role: 'fighter',
    image: '/assets/spacecrafts/comet.webp',
    attack: 22,
    defense: 14,
    cargo: 220,
    speed: 100,
    miningRate: 0,
    buildTime: 45,
    crew: 2,
    requirements: { research: { weapons: 1, ion_propulsion: 1 }, buildings: { shipyard: 3 } },
    costs: [
      { resourceKey: 'carbon', amount: 130 },
      { resourceKey: 'titanium', amount: 100 },
      { resourceKey: 'hydrogenium', amount: 30 },
    ],
  },
  {
    key: 'javelin',
    name: 'Javelin',
    description: 'Heavy assault fighter with superior firepower and thick plating.',
    role: 'fighter',
    image: '/assets/spacecrafts/javelin.webp',
    attack: 35,
    defense: 20,
    cargo: 250,
    speed: 100,
    miningRate: 0,
    buildTime: 75,
    crew: 3,
    requirements: { research: { weapons: 2, armor: 2 }, buildings: { shipyard: 4 } },
    costs: [
      { resourceKey: 'carbon', amount: 200 },
      { resourceKey: 'titanium', amount: 175 },
      { resourceKey: 'hydrogenium', amount: 70 },
    ],
  },
  {
    key: 'sentinel',
    name: 'Sentinel',
    description: 'Heavy escort craft with strong defensive systems.',
    role: 'fighter',
    image: '/assets/spacecrafts/sentinel.webp',
    attack: 20,
    defense: 30,
    cargo: 80,
    speed: 90,
    miningRate: 0,
    buildTime: 90,
    crew: 4,
    requirements: { research: { armor: 2, shields: 2 }, buildings: { shipyard: 4 } },
    costs: [
      { resourceKey: 'carbon', amount: 180 },
      { resourceKey: 'titanium', amount: 160 },
      { resourceKey: 'hydrogenium', amount: 100 },
    ],
  },
  {
    key: 'ares',
    name: 'Ares',
    description: 'Heavy assault capital ship optimized for frontline combat.',
    role: 'fighter',
    image: '/assets/spacecrafts/ares.webp',
    attack: 225,
    defense: 130,
    cargo: 600,
    speed: 90,
    miningRate: 0,
    buildTime: 360,
    crew: 10,
    requirements: {
      research: { weapons: 3, armor: 3, ion_propulsion: 2, capital_hulls: 1 },
      buildings: { shipyard: 8 },
    },
    costs: [
      { resourceKey: 'carbon', amount: 1150 },
      { resourceKey: 'titanium', amount: 1000 },
      { resourceKey: 'hydrogenium', amount: 750 },
      { resourceKey: 'kyber_crystal', amount: 260 },
    ],
  },
  {
    key: 'hammer',
    name: 'Hammer',
    description:
      'Siege bomber. Survivors of a won battle take levels off a building or the station defense.',
    role: 'bomber',
    image: '/assets/spacecrafts/hammer.webp',
    attack: 10,
    defense: 60,
    cargo: 0,
    speed: 75,
    miningRate: 0,
    buildTime: 600,
    crew: 12,
    requirements: { research: { weapons: 2, armor: 3 }, buildings: { shipyard: 7 } },
    costs: [
      { resourceKey: 'carbon', amount: 800 },
      { resourceKey: 'titanium', amount: 900 },
      { resourceKey: 'hydrogenium', amount: 500 },
      { resourceKey: 'kyber_crystal', amount: 150 },
    ],
  },
  {
    key: 'nova',
    name: 'Nova',
    description: 'Frontline battleship with extreme defenses.',
    role: 'fighter',
    image: '/assets/spacecrafts/nova.webp',
    attack: 140,
    defense: 275,
    cargo: 600,
    speed: 80,
    miningRate: 0,
    buildTime: 400,
    crew: 14,
    requirements: {
      research: { armor: 3, shields: 2, capital_hulls: 1 },
      buildings: { shipyard: 8 },
    },
    costs: [
      { resourceKey: 'carbon', amount: 1300 },
      { resourceKey: 'titanium', amount: 1300 },
      { resourceKey: 'hydrogenium', amount: 920 },
      { resourceKey: 'kyber_crystal', amount: 260 },
    ],
  },
  {
    key: 'horus',
    name: 'Horus',
    description: 'Massive dreadnought with unparalleled firepower and capacity.',
    role: 'fighter',
    image: '/assets/spacecrafts/horus.webp',
    attack: 800,
    defense: 900,
    cargo: 2000,
    speed: 60,
    miningRate: 0,
    buildTime: 1200,
    crew: 30,
    requirements: {
      research: { weapons: 4, armor: 4, shields: 3, capital_hulls: 2 },
      buildings: { shipyard: 12 },
    },
    costs: [
      { resourceKey: 'carbon', amount: 3500 },
      { resourceKey: 'titanium', amount: 3700 },
      { resourceKey: 'hydrogenium', amount: 2900 },
      { resourceKey: 'kyber_crystal', amount: 1550 },
      { resourceKey: 'astatine', amount: 400 },
    ],
  },
  {
    key: 'reaper',
    name: 'Reaper',
    description: 'Colossal warship designed for total annihilation of enemy fleets.',
    role: 'fighter',
    image: '/assets/spacecrafts/reaper.webp',
    attack: 2000,
    defense: 2500,
    cargo: 4000,
    speed: 60,
    miningRate: 0,
    buildTime: 2400,
    crew: 60,
    requirements: {
      research: { weapons: 5, armor: 5, shields: 4, fabrication_lines: 3, capital_hulls: 2 },
      buildings: { shipyard: 14 },
    },
    costs: [
      { resourceKey: 'carbon', amount: 7000 },
      { resourceKey: 'titanium', amount: 7000 },
      { resourceKey: 'hydrogenium', amount: 7000 },
      { resourceKey: 'kyber_crystal', amount: 4700 },
      { resourceKey: 'astatine', amount: 2300 },
    ],
  },

  {
    key: 'mole',
    name: 'Mole',
    description: 'Compact mining vessel efficient in dense asteroid fields.',
    role: 'miner',
    image: '/assets/spacecrafts/mole.webp',
    attack: 3,
    defense: 3,
    cargo: 100,
    speed: 80,
    miningRate: 600,
    buildTime: 60,
    crew: 2,
    requirements: {},
    costs: [
      { resourceKey: 'carbon', amount: 80 },
      { resourceKey: 'titanium', amount: 60 },
      { resourceKey: 'hydrogenium', amount: 50 },
    ],
  },
  {
    key: 'titan',
    name: 'Titan',
    description: 'Large-scale deep space mining platform with massive cargo hold.',
    role: 'miner',
    image: '/assets/spacecrafts/titan.webp',
    attack: 5,
    defense: 10,
    cargo: 400,
    speed: 70,
    miningRate: 1600,
    buildTime: 360,
    crew: 6,
    requirements: {
      research: { extraction_algorithms: 2, cargo_compression: 2 },
      buildings: { shipyard: 5 },
    },
    costs: [
      { resourceKey: 'carbon', amount: 250 },
      { resourceKey: 'titanium', amount: 240 },
      { resourceKey: 'hydrogenium', amount: 150 },
      { resourceKey: 'kyber_crystal', amount: 50 },
    ],
  },
  // Salvage
  {
    key: 'collector',
    name: 'Collector',
    description: 'Small salvage collector for recovering wreckage and debris.',
    role: 'salvager',
    image: '/assets/spacecrafts/collector.webp',
    attack: 3,
    defense: 5,
    cargo: 250,
    speed: 80,
    miningRate: 500,
    buildTime: 60,
    crew: 2,
    requirements: { research: { cargo_compression: 1 }, buildings: { shipyard: 2 } },
    costs: [
      { resourceKey: 'carbon', amount: 150 },
      { resourceKey: 'titanium', amount: 150 },
      { resourceKey: 'hydrogenium', amount: 50 },
    ],
  },
  {
    key: 'reclaimer',
    name: 'Reclaimer',
    description: 'Large salvage platform for recovering high-value wreckage.',
    role: 'salvager',
    image: '/assets/spacecrafts/reclaimer.webp',
    attack: 6,
    defense: 9,
    cargo: 800,
    speed: 100,
    miningRate: 1400,
    buildTime: 480,
    crew: 8,
    requirements: {
      research: { cargo_compression: 3, extraction_algorithms: 2 },
      buildings: { shipyard: 6 },
    },
    costs: [
      { resourceKey: 'carbon', amount: 300 },
      { resourceKey: 'titanium', amount: 350 },
      { resourceKey: 'hydrogenium', amount: 150 },
      { resourceKey: 'kyber_crystal', amount: 100 },
    ],
  },
  // Colony
  {
    key: 'settler',
    name: 'Settler',
    description: 'Slow colony ship; carries the cargo a new station starts with and becomes it.',
    role: 'colony',
    image: '/assets/spacecrafts/settler.webp',
    attack: 0,
    defense: 20,
    cargo: 5000,
    speed: 60,
    miningRate: 0,
    buildTime: 1800,
    crew: 10,
    requirements: { research: { colony_logistics: 1 }, buildings: { shipyard: 4 } },
    costs: [
      { resourceKey: 'carbon', amount: 8000 },
      { resourceKey: 'titanium', amount: 8000 },
      { resourceKey: 'hydrogenium', amount: 3000 },
    ],
  },
  // Transport
  {
    key: 'courier',
    name: 'Courier',
    description: 'Quick freighter that moves resources between your own stations.',
    role: 'transport',
    image: '/assets/spacecrafts/courier.webp',
    attack: 0,
    defense: 5,
    cargo: 500,
    speed: 100,
    miningRate: 0,
    buildTime: 120,
    crew: 2,
    requirements: { research: { colony_logistics: 1 }, buildings: { shipyard: 4 } },
    costs: [
      { resourceKey: 'carbon', amount: 200 },
      { resourceKey: 'titanium', amount: 150 },
      { resourceKey: 'hydrogenium', amount: 80 },
    ],
  },
  {
    key: 'hauler',
    name: 'Hauler',
    description: 'Slow bulk freighter with a huge hold for supplying colonies.',
    role: 'transport',
    image: '/assets/spacecrafts/hauler.webp',
    attack: 0,
    defense: 15,
    cargo: 2000,
    speed: 60,
    miningRate: 0,
    buildTime: 480,
    crew: 6,
    requirements: {
      research: { colony_logistics: 1, cargo_compression: 2 },
      buildings: { shipyard: 7 },
    },
    costs: [
      { resourceKey: 'carbon', amount: 900 },
      { resourceKey: 'titanium', amount: 800 },
      { resourceKey: 'hydrogenium', amount: 400 },
      { resourceKey: 'kyber_crystal', amount: 80 },
    ],
  },
];

export const spacecrafts: SpacecraftSeedDefinition[] = definitions.map((definition) => ({
  ...definition,
  crewBuilding: crewBuildingOf(definition.role),
}));

/**
 * Launched against resources, never built or docked; flies one way to chart a sector. `costs` is
 * the base price, see `dronePrice`.
 */
export const VOYAGER_DRONE = {
  key: 'voyager',
  name: 'Voyager Drone',
  image: '/assets/spacecrafts/voyager.webp',
  role: 'drone',
  speed: 150,
  costs: { hydrogenium: 800, carbon: 300, titanium: 300 },
} as const satisfies { costs: ResourceMap } & Record<string, unknown>;

export const getSpacecraft = (key: string) =>
  spacecrafts.find((spacecraft) => spacecraft.key === key);

/** For keys from the database, which always point to a definition. */
export const requireSpacecraft = (key: string) => required(getSpacecraft(key), `spacecraft ${key}`);

/** Name, image, role and speed of what flies a world mission: the drone or a ship. */
export const missionCraft = (key: string) =>
  key === VOYAGER_DRONE.key ? VOYAGER_DRONE : requireSpacecraft(key);

/** Ships of a fleet by hull: capital ships need Capital Hulls, the map draws them large. */
export const fleetFormation = (fleet: Record<string, number>): FleetFormation => {
  const formation = { light: 0, capital: 0 };
  for (const [key, amount] of Object.entries(fleet)) {
    const capital = (getSpacecraft(key)?.requirements.research?.capital_hulls ?? 0) > 0;
    formation[capital ? 'capital' : 'light'] += amount;
  }
  return formation;
};

/** All a scanner tells of a fleet's size without Signature Analysis. */
export const fleetSizeClass = (ships: number): FleetSizeClass =>
  ships < 10 ? 'small' : ships < 50 ? 'medium' : ships < 150 ? 'large' : 'huge';

/** Massive asteroids need a large miner: only these hulls can work them. */
export const MASSIVE_ASTEROID_MINERS: readonly string[] = ['titan'];

/** Miners work asteroids, salvagers everything else; massive asteroids need a large miner. */
export const canMineAsteroid = (
  spacecraftKey: string,
  size: AsteroidSize,
  kind: AsteroidKind
): boolean => {
  const spacecraft = getSpacecraft(spacecraftKey);
  if (!spacecraft || spacecraft.miningRate <= 0) return false;
  if (kind !== 'asteroid') return spacecraft.role === 'salvager';
  return (
    spacecraft.role === 'miner' &&
    (size !== 'massive' || MASSIVE_ASTEROID_MINERS.includes(spacecraftKey))
  );
};

/** Crew places the ships take in one building, docked, away or still in the build queue. */
export const calculateCrewUsage = (
  building: CrewBuilding,
  entries: readonly { spacecraftKey: string; amount: number }[]
): number =>
  entries.reduce((used, entry) => {
    const { crew, crewBuilding } = requireSpacecraft(entry.spacecraftKey);
    return crewBuilding === building ? used + entry.amount * crew : used;
  }, 0);
