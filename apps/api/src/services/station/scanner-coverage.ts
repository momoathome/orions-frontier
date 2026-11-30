import { calculateScannerRange } from '@orions-frontier/game-config';
import type { ScannerCircle } from '@orions-frontier/shared';
import { getDb, type QueryDb } from '../../lib/db/index.js';
import { getAllianceCoverageKey, listAllianceMemberIds } from '../alliance/index.js';
import type { ScannerCoverage } from '../map/index.js';
import { getResearchModifiers } from '../research/index.js';
import { listScannerStationsByUser } from './repositories/stations.js';

type OwnedCoverage = ScannerCoverage & { userId: string };

/** Scanner circles of one player's stations, each with that player's Sensor Arrays. */
async function ownCoverages(db: QueryDb, userId: string): Promise<OwnedCoverage[]> {
  const rows = await listScannerStationsByUser(db, userId);
  const modifiers = await getResearchModifiers(userId, db);
  return rows.map((row) => ({
    userId,
    stationId: row.stationId,
    x: row.x,
    y: row.y,
    range: calculateScannerRange(row.level) * modifiers.scannerRange,
  }));
}

// known-limit: one entry per alliance, never evicted; bound it with an LRU once memory demands it.
const allianceCoverages = new Map<
  string,
  { version: number; loadedAt: number; coverages: OwnedCoverage[] }
>();
/** Bounds a missed version bump (e.g. a scanner finishing while its owner joins) to a minute. */
const ALLIANCE_COVERAGE_TTL_MS = 60_000;

/**
 * Scanner circles the user sees through: their own stations, or with an alliance and Linked
 * Alliance Scanner every member's (alliance radar). The alliance list is cached per process,
 * checked against the version in PostgreSQL on every call and reloaded after a minute at the
 * latest; map holds the visibility math, station the data.
 */
export async function getUserScannerCoverages(
  userId: string,
  db: QueryDb = getDb()
): Promise<OwnedCoverage[]> {
  const key = await getAllianceCoverageKey(db, userId);
  // The viewer's Linked Alliance Scanner gates the radar; the cache stays per alliance.
  if (!key || !(await getResearchModifiers(userId, db)).allianceRadar) {
    return ownCoverages(db, userId);
  }
  const cached = allianceCoverages.get(key.allianceId);
  const now = Date.now();
  if (cached?.version === key.version && now - cached.loadedAt < ALLIANCE_COVERAGE_TTL_MS) {
    return cached.coverages;
  }
  const coverages: OwnedCoverage[] = [];
  for (const memberId of await listAllianceMemberIds(db, key.allianceId)) {
    coverages.push(...(await ownCoverages(db, memberId)));
  }
  allianceCoverages.set(key.allianceId, { version: key.version, loadedAt: now, coverages });
  return coverages;
}

/** The circles for the map, own and allied, from the same list that decides visibility. */
export async function listScannerCircles(userId: string): Promise<ScannerCircle[]> {
  return (await getUserScannerCoverages(userId)).map(({ userId: owner, ...circle }) => ({
    ...circle,
    own: owner === userId,
  }));
}
