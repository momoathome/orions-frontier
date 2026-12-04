import type { ResearchLevels, ResourceKey } from '@orions-frontier/shared';
import { BASE_STATION_INTEGRITY } from './integrity.js';

/** Everything research changes, derived from the account's research levels. */
export interface ResearchModifiers {
  miningRate: number;
  cargo: number;
  speed: number;
  scannerRange: number;
  attack: number;
  shipDefense: number;
  stationDefense: number;
  crew: number;
  /** Delivered amount per unit taken from the asteroid. */
  yield: number;
  /** Percent off building and defense upgrade times, added to the Core bonus. */
  constructionBonus: number;
  /** Percent off spacecraft build times, added to the Shipyard bonus. */
  shipBuildBonus: number;
  /** Factor on building upgrade costs. */
  buildingCost: number;
  researchSlots: number;
  buildSlots: number;
  /** Spacecraft orders the shipyard builds at the same time. */
  shipSlots: number;
  /** Factor on warehouse capacity and protected stock (Hardened Storage). */
  storage: number;
  /** Factor on the integrity damage the own stations take (Damage Control). */
  integrityDamageTaken: number;
  /** Factor on the integrity damage the own surviving bombers deal (Siege Doctrine). */
  siegeDamage: number;
  /** Integrity the own stations regenerate up to (Structural Reinforcement). */
  maxIntegrity: number;
  /** Level every building of a newly founded colony starts at (Prefab Colonies). */
  colonyBuildingLevel: number;
  stationLimit: number;
  canExplore: boolean;
  /** Resources scanners reveal and miners can extract. */
  visibleResources: ResourceKey[];
  signatureAnalysis: boolean;
  /** Sees through the scanners of every alliance member (alliance radar). */
  allianceRadar: boolean;
  /** May warp at departure (see warp.ts). */
  warpDrive: boolean;
  autoReroute: boolean;
  /** Miners skip veins whose resource is full at the station (Smart Miners). */
  smartMining: boolean;
  autonomousFleet: boolean;
}

const BASE_RESOURCES: ResourceKey[] = ['carbon', 'titanium', 'hydrogenium'];

export function researchModifiers(research: ResearchLevels): ResearchModifiers {
  const level = (key: keyof ResearchLevels) => research[key] ?? 0;
  const percent = (key: keyof ResearchLevels, perLevel = 10) => 1 + (level(key) * perLevel) / 100;
  return {
    miningRate: percent('extraction_algorithms'),
    cargo: percent('cargo_compression'),
    speed: percent('ion_propulsion'),
    scannerRange: percent('sensor_arrays'),
    attack: percent('weapons'),
    shipDefense: percent('armor'),
    stationDefense: percent('shields', 20),
    crew: percent('fleet_coordination', 5),
    yield: percent('deep_core_drilling', 6),
    constructionBonus: level('construction_robotics') * 6,
    // 6 % per level: with the Shipyard's 45 % at level 15 it reaches the 75 % floor; Shipyard 16–20 only helps without it.
    shipBuildBonus: level('fabrication_lines') * 6,
    buildingCost: 1 - level('nanite_assembly') * 0.05,
    researchSlots: 1 + level('research_network'),
    buildSlots: 1 + level('parallel_construction'),
    shipSlots: 1 + level('parallel_shipyards'),
    storage: percent('hardened_storage', 20),
    integrityDamageTaken: 1 - level('damage_control') * 0.4,
    siegeDamage: percent('siege_doctrine'),
    // +25 keeps the coarse quarters outsiders see and adds a wave against Siege 1 and Siege 5 + DC.
    maxIntegrity: BASE_STATION_INTEGRITY + level('structural_reinforcement') * 25,
    colonyBuildingLevel: level('prefab_colonies') > 0 ? 5 : 1,
    // Home station plus 2 colonies, every Frontier Charter level adds one up to 10.
    stationLimit: 1 + level('colony_logistics') * 2 + level('frontier_charter'),
    canExplore: level('long_range_survey') > 0,
    visibleResources: [
      ...BASE_RESOURCES,
      ...(level('spectral_analysis') > 0 ? (['kyber_crystal'] as const) : []),
      ...(level('deep_spectral_analysis') > 0 ? (['astatine'] as const) : []),
    ],
    signatureAnalysis: level('signature_analysis') > 0,
    allianceRadar: level('linked_alliance_scanner') > 0,
    warpDrive: level('warp_drive') > 0,
    autoReroute: level('auto_reroute') > 0,
    smartMining: level('smart_mining') > 0,
    autonomousFleet: level('autonomous_fleet') > 0,
  };
}

/** Speed-ups never cut a duration below this share. */
const MIN_DURATION_FACTOR = 0.25;

/** Duration factor of percent speed-ups that add up, like Core and Construction Robotics. */
export const durationFactor = (bonusPercent: number): number =>
  Math.max(MIN_DURATION_FACTOR, 1 - bonusPercent / 100);

/** Nanite Assembly discount on building upgrade costs, rounded like the base costs. */
export const applyBuildingCostDiscount = <T extends { amount: number }>(
  costs: T[],
  factor: number
): T[] =>
  factor >= 1
    ? costs
    : costs.map((cost) => ({
        ...cost,
        amount: Math.max(10, Math.round((cost.amount * factor) / 10) * 10),
      }));
