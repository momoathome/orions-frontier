import type { OnboardingMissionKey, ResearchKey } from '@orions-frontier/shared';
import type { StationSection } from '../station/index.js';

/**
 * Where **Show** leads: a section of the home station, the research view, the alliance window or
 * the nearest sector a drone can explore.
 * For a research the card lists its open requirements, and **Show** opens the first one.
 */
export type MissionTarget =
  | { kind: 'station'; section: StationSection }
  | { kind: 'research'; focus: ResearchKey }
  | { kind: 'alliance' }
  | { kind: 'frontier' };

export const CHAPTER_TITLES: Record<number, string> = { 1: 'Commissioning', 2: 'Spreading Out' };

export const MISSION_TEXT: Record<
  OnboardingMissionKey,
  { title: string; why: string; target: MissionTarget }
> = {
  assign_miner: {
    title: 'Assign a Mole to an asteroid',
    why: 'Miners fly out, mine and bring cargo home on their own, also while you are away.',
    target: { kind: 'station', section: 'logistics' },
  },
  first_delivery: {
    title: 'Receive your first delivery',
    why: 'Watch the round trip on the map: out to the asteroid, mining, back to the station.',
    target: { kind: 'station', section: 'logistics' },
  },
  warehouse_2: {
    title: 'Upgrade the Warehouse to level 2',
    why: 'Storage sets how long you can stay away, and it shields part of your stock from raids.',
    target: { kind: 'station', section: 'buildings' },
  },
  spread_miners: {
    title: 'Mine two different resources',
    why: 'Build a second Mole and send it to an asteroid with a different primary resource. The reward Mole can take the third.',
    target: { kind: 'station', section: 'fleet' },
  },
  first_research: {
    title: 'Start your first research',
    why: 'Extraction Algorithms needs only Laboratory 1 and raises every miner’s yield.',
    target: { kind: 'research', focus: 'extraction_algorithms' },
  },
  shipyard_2: {
    title: 'Upgrade the Shipyard to level 2',
    why: 'Higher Shipyard levels unlock new classes: Merlin (also needs Weapons Technology 1) and Collector (also needs Cargo Compression 1).',
    target: { kind: 'station', section: 'buildings' },
  },
  scanner_3: {
    title: 'Upgrade the Scanner to level 3',
    why: 'More range reveals more asteroids and wrecks and spots attackers earlier.',
    target: { kind: 'station', section: 'buildings' },
  },
  first_defense: {
    title: 'Research Weapons Technology 1 and build a Merlin',
    why: 'Your station is safe from attacks only until the protection ends. Check the Defense tab.',
    target: { kind: 'station', section: 'defense' },
  },
  join_alliance: {
    title: 'Join or found an alliance',
    why: 'Allies share scanner views and can defend each other. Optional: skip it if you play alone.',
    target: { kind: 'alliance' },
  },
  spectral_analysis: {
    title: 'Research Spectral Analysis',
    why: 'Kyber Crystal shows up in scans and can be mined. It also opens Tier 3 of the research.',
    target: { kind: 'research', focus: 'spectral_analysis' },
  },
  long_range_survey: {
    title: 'Research Long-Range Survey',
    why: 'It allows expeditions: Voyager drones that chart unknown sectors beyond your own.',
    target: { kind: 'research', focus: 'long_range_survey' },
  },
  first_expedition: {
    title: 'Send a Voyager drone to an unknown sector',
    why: 'Click an unknown sector at the edge of the map. Once charted, it shows its asteroids and opens more space to expand into.',
    target: { kind: 'frontier' },
  },
  colony_logistics: {
    title: 'Research Colony Logistics',
    why: 'The map then shows free places for colonies. Founding one is up to you.',
    target: { kind: 'research', focus: 'colony_logistics' },
  },
};
