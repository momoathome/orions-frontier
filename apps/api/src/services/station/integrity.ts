import { isCoreProtected, stationIntegrity } from '@orions-frontier/game-config';
import type { QueryDb } from '../../lib/db/index.js';
import { listStationBuildingsByStations } from './repositories/station-buildings.js';

/** Exact integrity per station; show outsiders only its `coarseIntegrity` and `coreProtected`. */
export async function getStationIntegrities(
  db: QueryDb,
  stationIds: string[]
): Promise<Map<string, { integrity: number; coreProtected: boolean }>> {
  if (stationIds.length === 0) return new Map();
  const rows = await listStationBuildingsByStations(db, stationIds);
  const byStation = new Map<string, typeof rows>(stationIds.map((id) => [id, []]));
  for (const row of rows) byStation.get(row.stationId)?.push(row);
  return new Map(
    [...byStation].map(([id, buildings]) => [
      id,
      { integrity: stationIntegrity(buildings), coreProtected: isCoreProtected(buildings) },
    ])
  );
}
