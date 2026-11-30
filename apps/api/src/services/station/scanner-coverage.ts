import { calculateScannerRange } from '@orions-frontier/game-config';
import { getDb, type QueryDb } from '../../lib/db/index.js';
import { getAllianceCoverageKey, listAllianceMemberIds } from '../alliance/index.js';
import type { ScannerCoverage } from '../map/index.js';
import { getResearchModifiers } from '../research/index.js';
import { listScannerStationsByUser } from './repositories/stations.js';

/** Scanner circles of one player's stations, each with that player's Sensor Arrays. */
async function ownCoverages(db: QueryDb, userId: string): Promise<ScannerCoverage[]> {
  const rows = await listScannerStationsByUser(db, userId);
  const modifiers = await getResearchModifiers(userId, db);
  return rows.map((row) => ({
    stationId: row.stationId,
    x: row.x,
    y: row.y,
    range: calculateScannerRange(row.level) * modifiers.scannerRange,
  }));
}

// known-limit: one entry per alliance, never evicted; bound it with an LRU once memory demands it.
const allianceCoverages = new Map<string, { version: number; coverages: ScannerCoverage[] }>();

/**
 * Scanner circles the user sees through: their own stations, or with an alliance every member's
 * (alliance radar). The alliance list is cached per process and checked against the version in
 * PostgreSQL on every call, so it is never stale; map holds the visibility math, station the data.
 */
export async function getUserScannerCoverages(
  userId: string,
  db: QueryDb = getDb()
): Promise<ScannerCoverage[]> {
  const key = await getAllianceCoverageKey(db, userId);
  if (!key) return ownCoverages(db, userId);
  const cached = allianceCoverages.get(key.allianceId);
  if (cached?.version === key.version) return cached.coverages;
  const coverages: ScannerCoverage[] = [];
  for (const memberId of await listAllianceMemberIds(db, key.allianceId)) {
    coverages.push(...(await ownCoverages(db, memberId)));
  }
  allianceCoverages.set(key.allianceId, { version: key.version, coverages });
  return coverages;
}
