import type { ContractPlayer, ContractStation } from '../../services/contracts/index.js';

/**
 * Invented players at very different stages. The contract test draws hundreds of days for each, and
 * the report prints them to read.
 */
const station = (
  id: string,
  [core, shipyard, warehouse, scanner, hangar, laboratory]: readonly [
    number,
    number,
    number,
    number,
    number,
    number,
  ],
  [armor, cannon, drones, minefield]: readonly [number, number, number, number],
  [carbon, titanium, hydrogenium, kyber, astatine]: readonly [
    number,
    number,
    number,
    number,
    number,
  ],
  freeCrew: number
): ContractStation => ({
  id,
  buildings: { core, shipyard, warehouse, scanner, hangar, laboratory },
  defenses: {
    armor_plating: armor,
    guardian_cannon: cannon,
    defense_drones: drones,
    minefield,
  },
  stock: { carbon, titanium, hydrogenium, kyber_crystal: kyber, astatine },
  freeCrew,
});

const RESERVES = {
  carbon: 900_000,
  titanium: 900_000,
  hydrogenium: 600_000,
  kyber_crystal: 60_000,
  astatine: 25_000,
};
const EARLY = {
  extraction_algorithms: 1,
  sensor_arrays: 1,
  ion_propulsion: 1,
  weapons: 1,
} as const;
const MIDDLE = {
  ...EARLY,
  extraction_algorithms: 3,
  cargo_compression: 2,
  weapons: 2,
  armor: 1,
  shields: 1,
  spectral_analysis: 1,
  colony_logistics: 1,
  long_range_survey: 1,
} as const;
const LATE = {
  ...MIDDLE,
  extraction_algorithms: 5,
  cargo_compression: 5,
  ion_propulsion: 4,
  sensor_arrays: 4,
  weapons: 4,
  armor: 4,
  shields: 3,
  hardened_storage: 2,
  deep_spectral_analysis: 1,
  construction_robotics: 3,
  fabrication_lines: 3,
} as const;

export const CONTRACT_PROFILES: Record<string, ContractPlayer> = {
  'New player': {
    influence: 40,
    stations: [station('home', [2, 2, 3, 3, 2, 1], [1, 0, 0, 0], [900, 700, 300, 0, 0], 12)],
    research: { extraction_algorithms: 1 },
    minedPerHour: { carbon: 400, titanium: 600 },
    reachableReserves: { carbon: 60_000, titanium: 60_000, hydrogenium: 30_000 },
    fleet: { mole: 6, merlin: 1 },
  },
  'First week': {
    influence: 450,
    stations: [station('home', [5, 5, 5, 5, 4, 4], [3, 0, 2, 1], [6_000, 5_000, 2_500, 0, 0], 40)],
    research: EARLY,
    minedPerHour: { carbon: 700, titanium: 650, hydrogenium: 250 },
    reachableReserves: RESERVES,
    fleet: { mole: 18, merlin: 12, comet: 4 },
  },
  // A real station on its second day, with what was running and queued counted as done.
  'Second day, strong miners and no warships': {
    influence: 2_000,
    stations: [
      station('home', [5, 5, 10, 6, 7, 8], [6, 7, 7, 0], [14_000, 13_000, 12_000, 19_000, 0], 97),
    ],
    research: {
      extraction_algorithms: 5,
      cargo_compression: 5,
      hardened_storage: 2,
      auto_reroute: 1,
      ion_propulsion: 5,
      sensor_arrays: 2,
      long_range_survey: 1,
      spectral_analysis: 1,
      colony_logistics: 1,
      signature_analysis: 1,
      construction_robotics: 3,
      parallel_shipyards: 1,
      research_network: 1,
      weapons: 5,
      armor: 3,
      shields: 1,
    },
    minedPerHour: {
      carbon: 5_400,
      titanium: 6_400,
      hydrogenium: 4_300,
      kyber_crystal: 1_500,
    },
    reachableReserves: { ...RESERVES, kyber_crystal: 250_000 },
    fleet: { mole: 65, merlin: 5 },
  },
  'Middle, scanner left behind': {
    influence: 1_600,
    stations: [
      station('home', [8, 8, 8, 1, 8, 7], [6, 5, 5, 4], [20_000, 18_000, 9_000, 800, 0], 60),
    ],
    research: MIDDLE,
    minedPerHour: { carbon: 900, titanium: 700, hydrogenium: 350, kyber_crystal: 50 },
    reachableReserves: RESERVES,
    fleet: { mole: 20, titan: 6, merlin: 30, javelin: 10 },
  },
  'Middle, defenses left behind': {
    influence: 1_500,
    stations: [
      station('home', [8, 8, 8, 8, 8, 7], [1, 0, 0, 0], [20_000, 18_000, 9_000, 800, 0], 60),
    ],
    research: MIDDLE,
    minedPerHour: { carbon: 1_200, titanium: 400, hydrogenium: 400 },
    reachableReserves: RESERVES,
    fleet: { mole: 30, titan: 6 },
  },
  'Two resources at 7,500 per hour': {
    influence: 5_000,
    stations: [
      station(
        'home',
        [10, 10, 11, 9, 10, 9],
        [8, 7, 7, 6],
        [80_000, 90_000, 30_000, 3_000, 0],
        120
      ),
    ],
    research: MIDDLE,
    minedPerHour: { carbon: 2_500, titanium: 5_000 },
    reachableReserves: RESERVES,
    fleet: { mole: 20, titan: 30, javelin: 40, ares: 6 },
  },
  'Large with four stations': {
    influence: 14_000,
    stations: [
      station(
        'home',
        [14, 13, 14, 12, 13, 13],
        [12, 10, 11, 10],
        [200_000, 180_000, 90_000, 9_000, 4_000],
        200
      ),
      station('colony-1', [8, 6, 9, 7, 7, 3], [5, 0, 4, 3], [30_000, 25_000, 9_000, 500, 100], 80),
      station('colony-2', [6, 5, 7, 6, 6, 2], [3, 0, 2, 2], [15_000, 12_000, 6_000, 200, 0], 60),
      station('colony-3', [3, 2, 4, 3, 3, 1], [0, 0, 0, 0], [3_000, 2_500, 1_000, 0, 0], 30),
    ],
    research: LATE,
    minedPerHour: {
      carbon: 3_200,
      titanium: 2_900,
      hydrogenium: 1_600,
      kyber_crystal: 220,
      astatine: 60,
    },
    reachableReserves: RESERVES,
    fleet: { titan: 80, ares: 30, nova: 20, horus: 5, hauler: 12 },
  },
  Raider: {
    influence: 3_500,
    stations: [
      station('home', [9, 11, 9, 8, 11, 8], [6, 5, 5, 5], [45_000, 40_000, 30_000, 4_000, 300], 90),
    ],
    research: { ...MIDDLE, weapons: 4, armor: 3 },
    minedPerHour: { carbon: 200, titanium: 150, hydrogenium: 50 },
    reachableReserves: RESERVES,
    fleet: { mole: 6, javelin: 60, ares: 25, nova: 10 },
  },
  'One resource, hangar and storage full': {
    influence: 900,
    stations: [station('home', [6, 5, 4, 6, 5, 4], [3, 2, 3, 2], [15_200, 15_200, 1_000, 0, 0], 0)],
    research: EARLY,
    minedPerHour: { carbon: 1_600 },
    reachableReserves: { ...RESERVES, hydrogenium: 4_000 },
    fleet: { mole: 40 },
  },
  'Everything at its highest level': {
    influence: 200_000,
    stations: [
      station(
        'home',
        [20, 20, 20, 20, 20, 20],
        [15, 12, 15, 12],
        [2_000_000, 2_000_000, 900_000, 200_000, 100_000],
        400
      ),
    ],
    research: LATE,
    minedPerHour: { carbon: 5_000, titanium: 5_000, hydrogenium: 3_500, kyber_crystal: 500 },
    reachableReserves: RESERVES,
    fleet: { titan: 120, reaper: 20 },
  },
  'No miners at all': {
    influence: 200,
    stations: [station('home', [3, 3, 3, 3, 3, 2], [2, 0, 0, 0], [500, 400, 200, 0, 0], 20)],
    research: {},
    minedPerHour: {},
    reachableReserves: RESERVES,
    fleet: {},
  },
};
