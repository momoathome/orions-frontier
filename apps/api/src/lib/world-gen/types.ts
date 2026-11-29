import type {
  AsteroidKind,
  AsteroidSize,
  ResourceKey,
  SectorFeatures,
  VeinType,
} from '@orions-frontier/shared';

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
  kind: AsteroidKind;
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
  /** 3–5; a megastructure sector has 1–2. */
  fieldCount: number;
  asteroids: GeneratedAsteroid[];
  spawnSlots: GeneratedSpawnSlot[];
  features: SectorFeatures;
}
