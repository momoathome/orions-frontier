import type { OnboardingMissionKey, ResearchKey } from '@orions-frontier/shared';
import type { StationSection } from '../station/index.js';

/** Where **Show** leads: a section of the home station or the research view. */
export type MissionTarget =
  { kind: 'station'; section: StationSection } | { kind: 'research'; focus: ResearchKey };

export const CHAPTER_TITLES: Record<number, string> = { 1: 'Commissioning' };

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
    why: 'Higher Shipyard levels unlock new classes: Merlin (also needs Weapons 1) and Collector (also needs Cargo Compression 1).',
    target: { kind: 'station', section: 'buildings' },
  },
  scanner_3: {
    title: 'Upgrade the Scanner to level 3',
    why: 'More range reveals more asteroids and wrecks and spots attackers earlier.',
    target: { kind: 'station', section: 'buildings' },
  },
  first_defense: {
    title: 'Research Weapons 1 and build a Merlin',
    why: 'Your station is safe from attacks only until the protection ends. Check the Defense tab.',
    target: { kind: 'station', section: 'defense' },
  },
};
