import {
  required,
  type SpacecraftRole,
  type SpacecraftDefinitionCost,
  type Requirements,
  type ResourceMap,
  type AsteroidKind,
  type AsteroidSize,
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
  /** Research and station buildings needed before the first one can be built. */
  requirements: Requirements;
  costs: SpacecraftDefinitionCost[];
}

export const spacecrafts: SpacecraftSeedDefinition[] = [
  {
    key: 'merlin',
    name: 'Merlin',
    description: 'Fast and agile interceptor optimized for hit-and-run attacks.',
    role: 'fighter',
    image: '/assets/spacecrafts/merlin.webp',
    attack: 15,
    defense: 8,
    cargo: 50,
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
    attack: 20,
    defense: 12,
    cargo: 75,
    speed: 100,
    miningRate: 0,
    buildTime: 45,
    crew: 2,
    requirements: { research: { weapons: 2, ion_propulsion: 2 }, buildings: { shipyard: 3 } },
    costs: [
      { resourceKey: 'carbon', amount: 160 },
      { resourceKey: 'titanium', amount: 120 },
      { resourceKey: 'hydrogenium', amount: 40 },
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
    cargo: 100,
    speed: 100,
    miningRate: 0,
    buildTime: 75,
    crew: 4,
    requirements: { research: { weapons: 3, armor: 2 }, buildings: { shipyard: 4 } },
    costs: [
      { resourceKey: 'carbon', amount: 220 },
      { resourceKey: 'titanium', amount: 200 },
      { resourceKey: 'hydrogenium', amount: 80 },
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
    cargo: 35,
    speed: 90,
    miningRate: 0,
    buildTime: 90,
    crew: 5,
    requirements: { research: { armor: 3, shields: 1 }, buildings: { shipyard: 4 } },
    costs: [
      { resourceKey: 'carbon', amount: 200 },
      { resourceKey: 'titanium', amount: 180 },
      { resourceKey: 'hydrogenium', amount: 120 },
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
    cargo: 200,
    speed: 90,
    miningRate: 0,
    buildTime: 360,
    crew: 15,
    requirements: {
      research: { weapons: 5, armor: 5, ion_propulsion: 4 },
      buildings: { shipyard: 7 },
    },
    costs: [
      { resourceKey: 'carbon', amount: 450 },
      { resourceKey: 'titanium', amount: 400 },
      { resourceKey: 'hydrogenium', amount: 300 },
      { resourceKey: 'kyber_crystal', amount: 100 },
    ],
  },
  {
    key: 'hammer',
    name: 'Hammer',
    description: 'Slow siege bomber. Survivors of a won battle wear down station integrity.',
    role: 'bomber',
    image: '/assets/spacecrafts/hercules.webp',
    attack: 10,
    defense: 60,
    cargo: 0,
    speed: 50,
    miningRate: 0,
    buildTime: 600,
    crew: 12,
    requirements: { research: { weapons: 4, armor: 5 }, buildings: { shipyard: 7 } },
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
    cargo: 250,
    speed: 80,
    miningRate: 0,
    buildTime: 400,
    crew: 20,
    requirements: { research: { armor: 6, shields: 4 }, buildings: { shipyard: 8 } },
    costs: [
      { resourceKey: 'carbon', amount: 500 },
      { resourceKey: 'titanium', amount: 500 },
      { resourceKey: 'hydrogenium', amount: 350 },
      { resourceKey: 'kyber_crystal', amount: 100 },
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
    cargo: 1000,
    speed: 60,
    miningRate: 0,
    buildTime: 1200,
    crew: 60,
    requirements: { research: { weapons: 8, armor: 8, shields: 5 }, buildings: { shipyard: 10 } },
    costs: [
      { resourceKey: 'carbon', amount: 900 },
      { resourceKey: 'titanium', amount: 950 },
      { resourceKey: 'hydrogenium', amount: 750 },
      { resourceKey: 'kyber_crystal', amount: 400 },
      { resourceKey: 'astatine', amount: 100 },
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
    cargo: 2000,
    speed: 60,
    miningRate: 0,
    buildTime: 2400,
    crew: 120,
    requirements: {
      research: { weapons: 10, armor: 10, shields: 8, fabrication_lines: 6 },
      buildings: { shipyard: 12 },
    },
    costs: [
      { resourceKey: 'carbon', amount: 1500 },
      { resourceKey: 'titanium', amount: 1500 },
      { resourceKey: 'hydrogenium', amount: 1500 },
      { resourceKey: 'kyber_crystal', amount: 1000 },
      { resourceKey: 'astatine', amount: 500 },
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
      research: { extraction_algorithms: 4, cargo_compression: 3 },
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
    miningRate: 1500,
    buildTime: 60,
    crew: 2,
    requirements: { research: { cargo_compression: 2 }, buildings: { shipyard: 2 } },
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
    miningRate: 4000,
    buildTime: 480,
    crew: 8,
    requirements: {
      research: { cargo_compression: 6, extraction_algorithms: 4 },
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
    image: '/assets/spacecrafts/nomad.webp',
    attack: 0,
    defense: 20,
    cargo: 2000,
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
];

/** Launched against resources, never built or docked; flies one way to chart a sector. */
export const VOYAGER_DRONE = {
  key: 'voyager',
  name: 'Voyager Drone',
  image: '/assets/spacecrafts/probe.webp',
  role: 'drone',
  speed: 150,
  costs: { hydrogenium: 400, carbon: 150, titanium: 150 },
} as const satisfies { costs: ResourceMap } & Record<string, unknown>;

export const getSpacecraft = (key: string) =>
  spacecrafts.find((spacecraft) => spacecraft.key === key);

/** Für Schlüssel aus der Datenbank, die immer auf eine Definition zeigen. */
export const requireSpacecraft = (key: string) => required(getSpacecraft(key), `spacecraft ${key}`);

/** Name, image, role and speed of what flies a world mission: the drone or a ship. */
export const missionCraft = (key: string) =>
  key === VOYAGER_DRONE.key ? VOYAGER_DRONE : requireSpacecraft(key);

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

/** Crew places the ships take, docked, away or still in the build queue. */
export const calculateCrewUsage = (
  entries: readonly { spacecraftKey: string; amount: number }[]
): number =>
  entries.reduce(
    (used, entry) => used + entry.amount * requireSpacecraft(entry.spacecraftKey).crew,
    0
  );
