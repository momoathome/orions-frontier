import { AppError, ErrorCode, type AsteroidKind } from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { worldSeed } from '../../lib/world-config.js';
import { generateSector } from '../../lib/world-gen/sector-gen.js';
import { listSectorCoordinates } from './repositories/sectors.js';
import { ensureSector } from './sector.js';

export interface AdminWreck {
  kind: Exclude<AsteroidKind, 'asteroid' | 'debris'>;
  x: number;
  y: number;
  sectorX: number;
  sectorY: number;
  ring: number;
  discovered: boolean;
}

/**
 * Every wreck the world seed places within `radius` rings, discovered or not. Generation is
 * deterministic, so these are the positions `ensureSector` stores.
 */
export async function listWorldWrecks(radius: number): Promise<AdminWreck[]> {
  const known = new Set(
    (await listSectorCoordinates(getDb())).map((sector) => `${sector.sectorX}:${sector.sectorY}`)
  );
  const seed = worldSeed();
  const wrecks: AdminWreck[] = [];
  for (let sectorY = -radius; sectorY <= radius; sectorY += 1) {
    for (let sectorX = -radius; sectorX <= radius; sectorX += 1) {
      const ring = Math.max(Math.abs(sectorX), Math.abs(sectorY));
      const discovered = known.has(`${sectorX}:${sectorY}`);
      for (const { kind, x, y } of generateSector(sectorX, sectorY, seed).asteroids) {
        if (kind === 'asteroid' || kind === 'debris') continue;
        wrecks.push({ kind, x, y, sectorX, sectorY, ring, discovered });
      }
    }
  }
  return wrecks;
}

/** Dev tool: creates a sector as a drone would, so a far wreck can be inspected. */
export async function unlockSectorForDev(sectorX: number, sectorY: number): Promise<string> {
  // A production world grows only through drones and settlers.
  if (process.env['NODE_ENV'] === 'production') {
    throw new AppError(ErrorCode.FORBIDDEN, 'Sector unlock is a development tool');
  }
  return getDb().transaction((tx) => ensureSector(tx, sectorX, sectorY));
}
