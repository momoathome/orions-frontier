import { stationIntegrity } from '@orions-frontier/game-config';
import type { QueryDb } from '../../lib/db/index.js';
import { listStationBuildingsByStations } from './repositories/station-buildings.js';

/** Exact integrity per station; show outsiders only `coarseIntegrity` and `isCoreProtected`. */
export async function getStationIntegrities(
  db: QueryDb,
  stationIds: string[]
): Promise<Map<string, number>> {
  if (stationIds.length === 0) return new Map();
  const rows = await listStationBuildingsByStations(db, stationIds);
  const byStation = new Map<string, typeof rows>(stationIds.map((id) => [id, []]));
  for (const row of rows) byStation.get(row.stationId)?.push(row);
  return new Map([...byStation].map(([id, buildings]) => [id, stationIntegrity(buildings)]));
}
