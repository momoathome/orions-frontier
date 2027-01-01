import { getDb } from '../../lib/db/index.js';
import { listTravelingTripsByAsteroid } from '../fleet/index.js';
import {
  canMineAsteroid,
  requireSpacecraft,
  type ResearchModifiers,
} from '@orions-frontier/game-config';
import {
  isOneOf,
  resourceKeys as allResourceKeys,
  type ResourceKey,
  type ResourceMap,
  type ResourceSearchResponse,
  type ResourceSearchSort,
} from '@orions-frontier/shared';
import { WORLD_CONFIG } from '../../lib/world-config.js';
import type {
  AsteroidDetail,
  AsteroidDetailAssignment,
  AsteroidVein,
  VisibleAsteroid,
} from '@orions-frontier/shared';
import {
  getUserRevealedAsteroidIds,
  isAsteroidKnown,
  isAsteroidScanned,
  type ScannerCoverage,
  type VisibilityProjectionStats,
  findVisibleAsteroid,
  listAsteroidAssignmentsWithOwner,
  listAsteroidSummariesInChunks,
  listAsteroidsWithResourceInChunks,
  listAsteroidVeins,
  listAsteroidVeinsInChunks,
  isPointVisible,
  scannerChunkBounds,
} from '../map/index.js';
import { getResearchModifiers } from '../research/index.js';
import { getUserScannerCoverages } from '../station/index.js';

export interface ChunkQueryParams {
  minChunkX: number;
  maxChunkX: number;
  minChunkY: number;
  maxChunkY: number;
}

/**
 * Every asteroid with a vein the viewer's research reveals is listed with its size and kind;
 * resource and reserve only inside scanner coverage.
 */
export const getVisibleChunkAsteroids = async (
  params: ChunkQueryParams,
  coverages: readonly ScannerCoverage[],
  visibleResources: readonly ResourceKey[],
  stats?: VisibilityProjectionStats,
  scannerBypass = false,
  revealedIds: ReadonlySet<string> = new Set()
): Promise<VisibleAsteroid[]> => {
  const db = getDb();
  const rows = await listAsteroidSummariesInChunks(
    db,
    params,
    scannerBypass ? allResourceKeys : visibleResources
  );
  if (stats) stats.asteroidCandidates = rows.length;

  const scanned = (row: (typeof rows)[number]) =>
    scannerBypass || isAsteroidScanned(coverages, revealedIds, row);
  return rows
    .filter((row) => isAsteroidKnown(row.kind, scanned(row)))
    .map((row) =>
      scanned(row)
        ? {
            id: row.id,
            x: row.x,
            y: row.y,
            chunkX: row.chunkX,
            chunkY: row.chunkY,
            scanned: true,
            size: row.size,
            kind: row.kind,
            primaryResourceKey: row.primaryResourceKey,
            remainingFraction: row.remainingFraction,
            ...(row.kind === 'debris' && { createdAt: row.createdAt.toISOString() }),
          }
        : {
            id: row.id,
            x: row.x,
            y: row.y,
            chunkX: row.chunkX,
            chunkY: row.chunkY,
            scanned: false,
            size: row.size,
            kind: row.kind,
            primaryResourceKey: null,
            remainingFraction: null,
          }
    );
};

const RESOURCE_SEARCH_LIMIT = 50;

/**
 * Asteroids, wrecks and debris inside the viewer's scanner coverage that hold `resource`; with
 * 'wreck', every wreck and debris field with anything left. Same coverage and vein research rules as
 * the map; nothing outside is listed. Sorted before the limit, so a rich asteroid far from `origin`
 * is not cut off by 50 poor ones close by.
 */
export async function searchVisibleResource(
  userId: string,
  resource: ResourceKey | 'wreck',
  origin: { x: number; y: number },
  sort: ResourceSearchSort = 'nearest'
): Promise<ResourceSearchResponse> {
  const db = getDb();
  const [coverages, modifiers] = await Promise.all([
    getUserScannerCoverages(userId, db),
    getResearchModifiers(userId, db),
  ]);
  const bounds = scannerChunkBounds(coverages, WORLD_CONFIG.CHUNK_SIZE);
  if (bounds.length === 0) return { hits: [], truncated: false };
  const rows = await listAsteroidsWithResourceInChunks(
    db,
    bounds,
    resource === 'wreck' ? null : resource,
    modifiers.visibleResources
  );
  const distance = (row: { x: number; y: number }) =>
    Math.hypot(row.x - origin.x, row.y - origin.y);
  const hits = rows
    .filter((row) => isPointVisible(coverages, row))
    .sort(
      (a, b) =>
        (sort === 'primary' ? Number(b.primary) - Number(a.primary) : 0) ||
        (sort === 'amount' ? b.remainingAmount - a.remainingAmount : 0) ||
        distance(a) - distance(b)
    );
  return {
    hits: hits.slice(0, RESOURCE_SEARCH_LIMIT),
    truncated: hits.length > RESOURCE_SEARCH_LIMIT,
  };
}

/** What is left in the scanned asteroids that one of the given ships can mine; no salvage. */
export async function sumMineableReserves(
  userId: string,
  spacecraftKeys: readonly string[]
): Promise<ResourceMap> {
  const db = getDb();
  const [coverages, { visibleResources }] = await Promise.all([
    getUserScannerCoverages(userId, db),
    getResearchModifiers(userId, db),
  ]);
  const bounds = scannerChunkBounds(coverages, WORLD_CONFIG.CHUNK_SIZE);
  const reserves: ResourceMap = {};
  if (bounds.length === 0) return reserves;
  for (const row of await listAsteroidVeinsInChunks(db, bounds, visibleResources)) {
    if (row.kind !== 'asteroid' || !isPointVisible(coverages, row)) continue;
    if (!spacecraftKeys.some((key) => canMineAsteroid(key, row.size, row.kind))) continue;
    reserves[row.resourceKey] = (reserves[row.resourceKey] ?? 0) + row.remainingAmount;
  }
  return reserves;
}

export const getAsteroidById = async (
  id: string,
  userId: string,
  scannerBypass = false
): Promise<AsteroidDetail | null> => {
  const db = getDb();

  const [coverages, revealedIds, modifiers] = await Promise.all([
    scannerBypass ? Promise.resolve([]) : getUserScannerCoverages(userId),
    scannerBypass ? Promise.resolve(new Set<string>()) : getUserRevealedAsteroidIds(userId),
    getResearchModifiers(userId, db),
  ]);
  const visibleResources: readonly ResourceKey[] = scannerBypass
    ? allResourceKeys
    : modifiers.visibleResources;
  // Without visible ore left the asteroid does not exist for this viewer; showing a mined-out one
  // would betray its unresearched veins.
  const row = await findVisibleAsteroid(db, id, visibleResources);
  if (!row) return null;
  const scanned = scannerBypass || isAsteroidScanned(coverages, revealedIds, row);
  if (!isAsteroidKnown(row.kind, scanned)) return null;

  const [veins, assignmentRows, travelingTrips] = await Promise.all([
    listAsteroidVeins(db, id, visibleResources),
    listAsteroidAssignmentsWithOwner(db, id),
    listTravelingTripsByAsteroid(db, id),
  ]);

  return {
    id: row.id,
    x: row.x,
    y: row.y,
    chunkX: row.chunkX,
    chunkY: row.chunkY,
    scanned,
    size: row.size,
    kind: row.kind,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    veins: (scanned ? veins : []).map((v): AsteroidVein => ({
      id: v.id,
      veinType: v.veinType,
      resourceKey: v.resourceKey,
      remainingAmount: v.remainingAmount,
      initialAmount: v.initialAmount,
    })),
    ...describeOperations(
      assignmentRows,
      travelingTrips,
      userId,
      modifiers,
      // Salvage cargo shows in full, like the wreck's veins.
      row.kind === 'asteroid' ? visibleResources : allResourceKeys,
      scanned,
      scannerBypass
    ),
  };
};

type AssignmentRow = Awaited<ReturnType<typeof listAsteroidAssignmentsWithOwner>>[number];
type TravelingTrip = Awaited<ReturnType<typeof listTravelingTripsByAsteroid>>[number];

/**
 * Mining on the asteroid, visible to viewers with an own assignment there. Outside the scanner
 * only the viewer's own assignments and cargo show.
 */
function describeOperations(
  assignmentRows: AssignmentRow[],
  travelingTrips: TravelingTrip[],
  userId: string,
  modifiers: ResearchModifiers,
  visibleResources: readonly ResourceKey[],
  scanned: boolean,
  scannerBypass: boolean
): Pick<AsteroidDetail, 'operationsVisible' | 'assignments' | 'inTransit'> {
  const ownAssignmentIds = new Set(
    assignmentRows.filter((row) => row.ownerUserId === userId).map((row) => row.id)
  );
  const mayObserveOperations = scannerBypass || ownAssignmentIds.size > 0;
  if (!mayObserveOperations) return { operationsVisible: false, assignments: [], inTransit: {} };

  // Miners fly individually; each assignment shows its next arrival.
  const activeTrips = new Map(
    travelingTrips
      .slice()
      .sort((a, b) => b.arrivesAt.getTime() - a.arrivesAt.getTime())
      .flatMap((trip) =>
        trip.assignmentId && (trip.purpose === 'mine' || trip.purpose === 'mining_return')
          ? [[trip.assignmentId, { ...trip, purpose: trip.purpose }] as const]
          : []
      )
  );

  // Cargo of unresearched resources stays hidden, also in co-miners' manifests.
  const visibleCargo = (cargo: ResourceMap): ResourceMap =>
    Object.fromEntries(Object.entries(cargo).filter(([key]) => isOneOf(visibleResources, key)));
  const inTransit: Record<string, number> = {};
  const isVisible = (assignmentId: string | null) =>
    scanned || (assignmentId !== null && ownAssignmentIds.has(assignmentId));
  for (const trip of travelingTrips) {
    if (!trip.cargoManifest || !isVisible(trip.assignmentId)) continue;
    for (const [key, amount] of Object.entries(visibleCargo(trip.cargoManifest))) {
      inTransit[key] = (inTransit[key] ?? 0) + amount;
    }
  }

  // Research is account-wide; only the viewer's own assignments show it.
  const assignments = assignmentRows
    .filter((assignment) => isVisible(assignment.id))
    .map((assignment): AsteroidDetailAssignment => {
      const spacecraft = requireSpacecraft(assignment.spacecraftKey);
      const isOwnAssignment = assignment.ownerUserId === userId;
      const miningRate = spacecraft.miningRate * (isOwnAssignment ? modifiers.miningRate : 1);
      const cargo = spacecraft.cargo * (isOwnAssignment ? modifiers.cargo : 1);
      const activeTrip = activeTrips.get(assignment.id);
      return {
        id: assignment.id,
        stationId: isOwnAssignment ? assignment.stationId : null,
        spacecraftKey: assignment.spacecraftKey,
        spacecraftName: spacecraft.name,
        spacecraftMiningRate: miningRate,
        spacecraftCargo: cargo,
        assignedAmount: assignment.assignedAmount,
        assignedAt: assignment.assignedAt.toISOString(),
        recallRequestedAt: assignment.recallRequestedAt?.toISOString() ?? null,
        recallRequestedAmount: assignment.recallRequestedAmount,
        activeTrip: activeTrip
          ? {
              id: activeTrip.id,
              purpose: activeTrip.purpose,
              groupSize: activeTrip.groupSize,
              departedAt: activeTrip.departedAt.toISOString(),
              arrivesAt: activeTrip.arrivesAt.toISOString(),
              cargoManifest: activeTrip.cargoManifest && visibleCargo(activeTrip.cargoManifest),
            }
          : null,
      };
    });
  return { operationsVisible: true, assignments, inTransit };
}
