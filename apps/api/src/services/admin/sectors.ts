import {
  AppError,
  ErrorCode,
  type AdminSector,
  type AdminSectorDetail,
  type AdminSectorPage,
} from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { WORLD_CONFIG } from '../../lib/world-config.js';
import { countSectors, findSectorWithFigures, listSectorsWithFigures } from '../map/index.js';
import { listActiveStationsInSectorWithOwner } from '../station/index.js';

/** The middle of a sector. */
export const sectorPosition = (sectorX: number, sectorY: number) => ({
  x: sectorX * WORLD_CONFIG.SECTOR.WIDTH,
  y: sectorY * WORLD_CONFIG.SECTOR.HEIGHT,
});

const toSector = (
  row: Awaited<ReturnType<typeof listSectorsWithFigures>>[number]
): AdminSector => ({
  ...row,
  position: sectorPosition(row.sectorX, row.sectorY),
  unlockedAt: row.unlockedAt.toISOString(),
});

export async function getSectors(page: {
  limit: number;
  offset: number;
}): Promise<AdminSectorPage> {
  const db = getDb();
  const [total, sectors] = await Promise.all([countSectors(db), listSectorsWithFigures(db, page)]);
  return { total, sectors: sectors.map(toSector) };
}

export async function getSector(id: string): Promise<AdminSectorDetail> {
  const db = getDb();
  const [sector, activeStations] = await Promise.all([
    findSectorWithFigures(db, id),
    listActiveStationsInSectorWithOwner(db, id),
  ]);
  if (!sector) throw new AppError(ErrorCode.NOT_FOUND, 'No such sector');
  return { ...toSector(sector), activeStations };
}
