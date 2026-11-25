import type { FrontierTarget, SectorSlot } from '@orions-frontier/shared';

/** What a map click asks to launch: a drone to an unknown sector or a settler to a free slot. */
export type MissionLaunch =
  { kind: 'drone'; target: FrontierTarget } | { kind: 'colony'; slot: SectorSlot };
