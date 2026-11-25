import type { AsteroidSize, ResourceKey, VeinType } from '@orions-frontier/shared';

export type { AsteroidSize, VeinType };

export interface GeneratedVein {
  veinType: VeinType;
  resourceKey: ResourceKey;
  remainingAmount: number;
}

export interface GeneratedAsteroid {
  x: number;
  y: number;
  chunkX: number;
  chunkY: number;
  size: AsteroidSize;
  veins: GeneratedVein[];
}

export interface GeneratedSpawnSlot {
  slotIndex: number;
  x: number;
  y: number;
}

export interface GeneratedSector {
  sectorX: number;
  sectorY: number;
  seed: string;
  fieldCount: 3 | 4 | 5;
  /** The rare resource of the focus field; null when the sector has none. */
  rareResource: ResourceKey | null;
  asteroids: GeneratedAsteroid[];
  spawnSlots: GeneratedSpawnSlot[];
}
