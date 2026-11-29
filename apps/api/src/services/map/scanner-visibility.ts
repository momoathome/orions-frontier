import type { AsteroidKind } from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { listWorkedAsteroidIdsByUser } from './repositories/asteroids.js';

export interface WorldPoint {
  x: number;
  y: number;
}

export interface ScannerCoverage extends WorldPoint {
  stationId: string;
  range: number;
}

export interface ChunkRange {
  minChunkX: number;
  maxChunkX: number;
  minChunkY: number;
  maxChunkY: number;
}

export interface VisibilityProjectionStats {
  asteroidCandidates?: number;
  stationCandidates?: number;
}

type ScannerDb = Pick<ReturnType<typeof getDb>, 'select' | 'selectDistinct'>;

/** Asteroids outside scanner coverage that the user's own miners have already worked. */
export async function getUserRevealedAsteroidIds(
  userId: string,
  db: ScannerDb = getDb()
): Promise<Set<string>> {
  return new Set(await listWorkedAsteroidIdsByUser(db, userId));
}

export function isPointVisible(coverages: readonly ScannerCoverage[], point: WorldPoint): boolean {
  return coverages.some((coverage) => {
    const dx = point.x - coverage.x;
    const dy = point.y - coverage.y;
    return dx * dx + dy * dy <= coverage.range * coverage.range;
  });
}

/** Scanned: inside the viewer's coverage, or worked by the viewer's own ships. */
export const isAsteroidScanned = (
  coverages: readonly ScannerCoverage[],
  revealedIds: ReadonlySet<string>,
  asteroid: WorldPoint & { id: string }
): boolean => revealedIds.has(asteroid.id) || isPointVisible(coverages, asteroid);

/**
 * Battle debris exists for a viewer only once scanned; asteroids and generated wrecks show their
 * position and shape everywhere, their contents only in coverage.
 */
export const isAsteroidKnown = (kind: AsteroidKind, scanned: boolean): boolean =>
  kind !== 'debris' || scanned;

export function visibleChunkBounds(
  coverages: readonly ScannerCoverage[],
  requested: ChunkRange,
  chunkSize: number
): ChunkRange[] {
  return scannerChunkBounds(coverages, chunkSize).flatMap((coverageBounds) => {
    const bounds: ChunkRange = {
      minChunkX: Math.max(requested.minChunkX, coverageBounds.minChunkX),
      maxChunkX: Math.min(requested.maxChunkX, coverageBounds.maxChunkX),
      minChunkY: Math.max(requested.minChunkY, coverageBounds.minChunkY),
      maxChunkY: Math.min(requested.maxChunkY, coverageBounds.maxChunkY),
    };
    return bounds.minChunkX <= bounds.maxChunkX && bounds.minChunkY <= bounds.maxChunkY
      ? [bounds]
      : [];
  });
}

export function scannerChunkBounds(
  coverages: readonly ScannerCoverage[],
  chunkSize: number
): ChunkRange[] {
  return coverages.map((coverage) => ({
    minChunkX: Math.floor((coverage.x - coverage.range) / chunkSize),
    maxChunkX: Math.floor((coverage.x + coverage.range) / chunkSize),
    minChunkY: Math.floor((coverage.y - coverage.range) / chunkSize),
    maxChunkY: Math.floor((coverage.y + coverage.range) / chunkSize),
  }));
}
