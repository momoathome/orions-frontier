import type { SlotView } from './world.js';
import type { ResourceMap } from './resource.js';

export type WorldMissionType = 'expedition' | 'colonization';
export type WorldMissionStatus = 'traveling' | 'arrived' | 'cancelled';

export interface WorldMission {
  id: string;
  originStationId: string;
  missionType: WorldMissionType;
  targetSectorX: number;
  targetSectorY: number;
  targetX: number | null;
  targetY: number | null;
  colonyName: string | null;
  /** What a settler carries; null for an expedition. */
  cargo: ResourceMap | null;
  spacecraftName: string;
  departedAt: string;
  arrivesAt: string;
  status: WorldMissionStatus;
}

export interface FrontierTarget {
  sectorX: number;
  sectorY: number;
  x: number;
  y: number;
  distance: number;
  travelHours: number | null;
}

/** GET /world/frontier: targets plus the research limits for expeditions and colonies. */
export interface FrontierResponse {
  targets: FrontierTarget[];
  expeditions: { active: number; limit: number; canExplore: boolean };
  /** `stations` counts own stations plus colonization missions under way. */
  colonization: { stations: number; limit: number };
}

/** A slot on the sector map with the settler's travel time from the viewing station. */
export interface SectorSlot extends SlotView {
  travelHours: number;
}

export type StarClass = 'red' | 'orange' | 'yellow' | 'white' | 'blue';

/** Public scenery of a sector, no game effect. `radius` is in world units. */
export interface SectorFeatures {
  /** One sector per 2×2 block has a star; absent elsewhere and on sectors from before features. */
  star?: { x: number; y: number; starClass: StarClass; radius: number };
}

/** GET /world/sectors: sectors, their slots and the frontier ring, plus the mission limits. */
export interface SectorMapResponse extends FrontierResponse {
  sectorSize: { width: number; height: number };
  sectors: { sectorX: number; sectorY: number; features: SectorFeatures }[];
  slots: SectorSlot[];
}

export interface KnownSector extends FrontierTarget {
  id: string;
  hasOwnStation: boolean;
}
