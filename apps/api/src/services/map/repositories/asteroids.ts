import { and, between, eq, exists, gt, inArray, ne, or, sql, sum } from 'drizzle-orm';
import { required, type ResourceKey } from '@orions-frontier/shared';
import { ownerFlags, ownerShare, playersAndBots } from '../../../lib/db/by-owner.js';
import type { getDb, QueryDb, Tx } from '../../../lib/db/index.js';
import { asteroidAssignments, asteroids, asteroidVeins } from '../../../lib/db/schema/asteroids.js';
import { minedOutAsteroids } from '../../../lib/db/schema/mined-out-asteroids.js';
import { spacecraftTrips } from '../../../lib/db/schema/spacecraft-trips.js';
import { stations } from '../../../lib/db/schema/stations.js';
import { users } from '../../../lib/db/schema/users.js';

/** Narrowed db so world generation and seeding can pass a transaction or a stub. */
type InsertDb = Pick<ReturnType<typeof getDb>, 'insert'>;
type ScannerDb = Pick<ReturnType<typeof getDb>, 'select' | 'selectDistinct'>;

export interface ChunkBounds {
  minChunkX: number;
  maxChunkX: number;
  minChunkY: number;
  maxChunkY: number;
}

/** Resources a viewer's research reveals; veins of other resources stay hidden, except in wrecks. */
type VisibleResources = readonly ResourceKey[];

const visibleKeysSql = (resourceKeys: VisibleResources) =>
  sql.join(
    resourceKeys.map((key) => sql`${key}`),
    sql`, `
  );

// Drizzle renders columns unqualified in single-table selects, so `id` would bind to `v.id`.
const outerAsteroidId = sql.raw('"asteroids"."id"');

/** Vein `v` of the outer asteroid is visible: researched, or the asteroid is a wreck or debris. */
const veinVisibleSql = (resourceKeys: VisibleResources) =>
  sql`(v.resource_key IN (${visibleKeysSql(resourceKeys)}) OR ${sql.raw('"asteroids"."kind"')} <> 'asteroid')`;

/** Same rule from the vein side: salvage shows and yields every resource it holds. */
const veinRowVisible = (resourceKeys: VisibleResources) =>
  or(
    inArray(asteroidVeins.resourceKey, [...resourceKeys]),
    sql`EXISTS (SELECT 1 FROM asteroids a WHERE a.id = ${sql.raw('"asteroid_veins"."asteroid_id"')} AND a.kind <> 'asteroid')`
  );

/** First visible vein by rank: primary, then secondary, then trace. */
const visiblePrimaryResourceSql = (resourceKeys: VisibleResources) =>
  sql<ResourceKey>`(
    SELECT v.resource_key FROM asteroid_veins v
    WHERE v.asteroid_id = ${outerAsteroidId} AND ${veinVisibleSql(resourceKeys)}
    ORDER BY CASE v.vein_type WHEN 'primary' THEN 0 WHEN 'secondary' THEN 1 ELSE 2 END, v.id
    LIMIT 1
  )`;

// Only asteroids with visible ore left exist for a viewer; a mined-out one would betray its hidden veins.
const hasVisibleOreSql = (resourceKeys: VisibleResources) =>
  sql`EXISTS (
    SELECT 1 FROM asteroid_veins v
    WHERE v.asteroid_id = ${outerAsteroidId} AND ${veinVisibleSql(resourceKeys)}
      AND v.remaining_amount > 0
  )`;

export async function insertAsteroids(db: InsertDb, rows: (typeof asteroids.$inferInsert)[]) {
  await db.insert(asteroids).values(rows);
}

export async function insertAsteroidVeins(
  db: InsertDb,
  rows: (typeof asteroidVeins.$inferInsert)[]
) {
  await db.insert(asteroidVeins).values(rows);
}

/** The asteroid if the viewer can see ore left in it; otherwise it does not exist for them. */
export async function findVisibleAsteroid(db: QueryDb, id: string, resourceKeys: VisibleResources) {
  const [row] = await db
    .select()
    .from(asteroids)
    .where(and(eq(asteroids.id, id), hasVisibleOreSql(resourceKeys)))
    .limit(1);
  return row;
}

export async function findAsteroidForUpdate(tx: Tx, id: string) {
  const [row] = await tx.select().from(asteroids).where(eq(asteroids.id, id)).for('update');
  return row;
}

/**
 * Asteroids in the chunk range with a visible vein, their first visible resource and the
 * remaining fraction of their visible veins.
 */
export function listAsteroidSummariesInChunks(
  db: QueryDb,
  bounds: ChunkBounds,
  resourceKeys: VisibleResources
) {
  return db
    .select({
      id: asteroids.id,
      x: asteroids.x,
      y: asteroids.y,
      chunkX: asteroids.chunkX,
      chunkY: asteroids.chunkY,
      size: asteroids.size,
      kind: asteroids.kind,
      createdAt: asteroids.createdAt,
      primaryResourceKey: visiblePrimaryResourceSql(resourceKeys),
      remainingFraction: sql<number>`(
        SELECT LEAST(1, COALESCE(SUM(v.remaining_amount)::float / NULLIF(SUM(v.initial_amount), 0), 1))
        FROM asteroid_veins v
        WHERE v.asteroid_id = ${outerAsteroidId} AND ${veinVisibleSql(resourceKeys)}
      )`,
    })
    .from(asteroids)
    .where(
      and(
        between(asteroids.chunkX, bounds.minChunkX, bounds.maxChunkX),
        between(asteroids.chunkY, bounds.minChunkY, bounds.maxChunkY),
        hasVisibleOreSql(resourceKeys)
      )
    );
}

/**
 * Asteroids in any of the chunk ranges with a visible vein of `resource` left, how much of it
 * and whether it is the primary vein.
 * With `resource` null: every wreck and debris field that still holds something visible.
 * The caller still checks the exact scanner circles.
 */
export function listAsteroidsWithResourceInChunks(
  db: QueryDb,
  boundsList: readonly ChunkBounds[],
  resource: ResourceKey | null,
  resourceKeys: VisibleResources
) {
  const resourceVeins = sql`FROM asteroid_veins v
    WHERE v.asteroid_id = ${outerAsteroidId}
      ${resource === null ? sql`` : sql`AND v.resource_key = ${resource}`}
      AND v.remaining_amount > 0 AND ${veinVisibleSql(resourceKeys)}`;
  return db
    .select({
      id: asteroids.id,
      x: asteroids.x,
      y: asteroids.y,
      size: asteroids.size,
      kind: asteroids.kind,
      remainingAmount: sql<number>`(SELECT COALESCE(SUM(v.remaining_amount), 0)::int ${resourceVeins})`,
      primary: sql<boolean>`EXISTS (SELECT 1 ${resourceVeins} AND v.vein_type = 'primary')`,
    })
    .from(asteroids)
    .where(
      and(
        or(
          ...boundsList.map((bounds) =>
            and(
              between(asteroids.chunkX, bounds.minChunkX, bounds.maxChunkX),
              between(asteroids.chunkY, bounds.minChunkY, bounds.maxChunkY)
            )
          )
        ),
        resource === null ? ne(asteroids.kind, 'asteroid') : undefined,
        sql`EXISTS (SELECT 1 ${resourceVeins})`
      )
    );
}

/** Primary, secondary, trace: the names happen to sort that way. Unsorted, mining reshuffles them. */
export function listAsteroidVeins(db: QueryDb, asteroidId: string, resourceKeys: VisibleResources) {
  return db
    .select()
    .from(asteroidVeins)
    .where(and(eq(asteroidVeins.asteroidId, asteroidId), veinRowVisible(resourceKeys)))
    .orderBy(asteroidVeins.veinType, asteroidVeins.id);
}

/** Locks the asteroid's visible veins oldest first, so concurrent claims cannot deadlock. */
export function listAsteroidVeinsForUpdate(
  tx: Tx,
  asteroidId: string,
  resourceKeys: VisibleResources
) {
  return tx
    .select({
      id: asteroidVeins.id,
      resourceKey: asteroidVeins.resourceKey,
      remainingAmount: asteroidVeins.remainingAmount,
    })
    .from(asteroidVeins)
    .where(and(eq(asteroidVeins.asteroidId, asteroidId), veinRowVisible(resourceKeys)))
    .orderBy(asteroidVeins.createdAt, asteroidVeins.id)
    .for('update');
}

export async function updateAsteroidVeinRemaining(tx: Tx, id: string, remainingAmount: number) {
  await tx.update(asteroidVeins).set({ remainingAmount }).where(eq(asteroidVeins.id, id));
}

/** Total reserve left in the asteroid's veins, only the visible ones if given; 0 if none. */
export async function sumAsteroidRemainingAmount(
  db: QueryDb,
  asteroidId: string,
  resourceKeys?: VisibleResources
) {
  const [reserve] = await db
    .select({ amount: sql<number>`coalesce(sum(${asteroidVeins.remainingAmount}), 0)::int` })
    .from(asteroidVeins)
    .where(
      and(
        eq(asteroidVeins.asteroidId, asteroidId),
        resourceKeys ? veinRowVisible(resourceKeys) : undefined
      )
    );
  return reserve?.amount ?? 0;
}

/** Returns the new assignment's id. */
export async function insertAsteroidAssignment(
  tx: Tx,
  values: typeof asteroidAssignments.$inferInsert
) {
  const [assignment] = await tx
    .insert(asteroidAssignments)
    .values(values)
    .returning({ id: asteroidAssignments.id });
  return required(assignment, 'assignment').id;
}

/**
 * Adds `amount` ships to the recall request of the user's assignment; false if it is not
 * theirs or fewer than that are still unrecalled. Atomic under concurrency.
 */
export async function addAssignmentRecallRequest(
  db: QueryDb,
  params: {
    assignmentId: string;
    asteroidId: string;
    userId: string;
    amount: number;
    requestedAt: Date;
  }
) {
  const { amount } = params;
  const result = await db
    .update(asteroidAssignments)
    .set({
      recallRequestedAt: params.requestedAt,
      recallRequestedAmount: sql`${asteroidAssignments.recallRequestedAmount} + ${amount}`,
    })
    .from(stations)
    .where(
      and(
        eq(asteroidAssignments.id, params.assignmentId),
        eq(asteroidAssignments.asteroidId, params.asteroidId),
        eq(asteroidAssignments.stationId, stations.id),
        eq(stations.userId, params.userId),
        sql`${asteroidAssignments.assignedAmount} - ${asteroidAssignments.recallRequestedAmount} >= ${amount}`
      )
    )
    .returning({ id: asteroidAssignments.id });
  return result.length > 0;
}

/** The station's assignments with asteroid position, size, visible resource and reserve left. */
export function listStationAssignmentsWithAsteroid(
  db: QueryDb,
  stationId: string,
  resourceKeys: VisibleResources
) {
  return db
    .select({
      id: asteroidAssignments.id,
      asteroidId: asteroidAssignments.asteroidId,
      spacecraftKey: asteroidAssignments.spacecraftKey,
      assignedAmount: asteroidAssignments.assignedAmount,
      waitingAmount: asteroidAssignments.waitingAmount,
      assignedAt: asteroidAssignments.assignedAt,
      status: asteroidAssignments.status,
      recallRequestedAt: asteroidAssignments.recallRequestedAt,
      recallRequestedAmount: asteroidAssignments.recallRequestedAmount,
      asteroidX: asteroids.x,
      asteroidY: asteroids.y,
      asteroidSize: asteroids.size,
      asteroidPrimaryResourceKey: visiblePrimaryResourceSql(resourceKeys),
      asteroidRemainingAmount: sql<number>`(
        SELECT COALESCE(SUM(v.remaining_amount), 0)::int
        FROM asteroid_veins v
        WHERE v.asteroid_id = ${outerAsteroidId} AND ${veinVisibleSql(resourceKeys)}
      )`,
    })
    .from(asteroidAssignments)
    .innerJoin(asteroids, eq(asteroids.id, asteroidAssignments.asteroidId))
    .where(eq(asteroidAssignments.stationId, stationId));
}

/** Assignments on one asteroid with the user owning each assigned station. */
export function listAsteroidAssignmentsWithOwner(db: QueryDb, asteroidId: string) {
  return db
    .select({
      id: asteroidAssignments.id,
      stationId: asteroidAssignments.stationId,
      spacecraftKey: asteroidAssignments.spacecraftKey,
      assignedAmount: asteroidAssignments.assignedAmount,
      waitingAmount: asteroidAssignments.waitingAmount,
      assignedAt: asteroidAssignments.assignedAt,
      recallRequestedAt: asteroidAssignments.recallRequestedAt,
      recallRequestedAmount: asteroidAssignments.recallRequestedAmount,
      ownerUserId: stations.userId,
    })
    .from(asteroidAssignments)
    .innerJoin(stations, eq(stations.id, asteroidAssignments.stationId))
    .where(eq(asteroidAssignments.asteroidId, asteroidId));
}

/** Asteroids the user's miners have already worked, i.e. returned cargo from. */
export async function listWorkedAsteroidIdsByUser(db: ScannerDb, userId: string) {
  // EXISTS stops at the first return per assignment, so the trip history does not add up.
  const rows = await db
    .selectDistinct({ asteroidId: asteroidAssignments.asteroidId })
    .from(asteroidAssignments)
    .innerJoin(stations, eq(stations.id, asteroidAssignments.stationId))
    .where(
      and(
        eq(stations.userId, userId),
        exists(
          db
            .select({ one: sql`1` })
            .from(spacecraftTrips)
            .where(
              and(
                eq(spacecraftTrips.assignmentId, asteroidAssignments.id),
                eq(spacecraftTrips.purpose, 'mining_return')
              )
            )
        )
      )
    );
  return rows.map((row) => row.asteroidId);
}

export async function deleteStationAssignments(tx: Tx, stationId: string) {
  await tx.delete(asteroidAssignments).where(eq(asteroidAssignments.stationId, stationId));
}

/** The start view: size is public like on the map, the composition needs a scanner. */
export function listAsteroidPositions(db: QueryDb) {
  return db.select({ x: asteroids.x, y: asteroids.y, size: asteroids.size }).from(asteroids);
}

export function listAsteroidPositionsInSector(db: QueryDb, sectorId: string) {
  return db
    .select({ x: asteroids.x, y: asteroids.y })
    .from(asteroids)
    .where(eq(asteroids.sectorId, sectorId));
}

/** Locks the assignment and returns it with its station and asteroid positions. */
export async function findAssignmentRouteForUpdate(tx: Tx, id: string) {
  const [row] = await tx
    .select({
      id: asteroidAssignments.id,
      stationId: asteroidAssignments.stationId,
      asteroidId: asteroidAssignments.asteroidId,
      assignedAmount: asteroidAssignments.assignedAmount,
      spacecraftKey: asteroidAssignments.spacecraftKey,
      stationX: stations.x,
      stationY: stations.y,
      asteroidX: asteroids.x,
      asteroidY: asteroids.y,
      recallRequestedAmount: asteroidAssignments.recallRequestedAmount,
      waitingAmount: asteroidAssignments.waitingAmount,
      warp: asteroidAssignments.warp,
    })
    .from(asteroidAssignments)
    .innerJoin(stations, eq(asteroidAssignments.stationId, stations.id))
    .innerJoin(asteroids, eq(asteroidAssignments.asteroidId, asteroids.id))
    .where(eq(asteroidAssignments.id, id))
    .for('update', { of: asteroidAssignments });
  return row;
}

/** Stations with miners grounded by a damaged Dock. */
export async function listStationsWithWaitingMiners(db: QueryDb): Promise<string[]> {
  const rows = await db
    .selectDistinct({ stationId: asteroidAssignments.stationId })
    .from(asteroidAssignments)
    .where(gt(asteroidAssignments.waitingAmount, 0))
    .orderBy(asteroidAssignments.stationId);
  return rows.map((row) => row.stationId);
}

/** Oldest job first. */
export function listWaitingAssignments(db: QueryDb, stationId: string) {
  return db
    .select({ id: asteroidAssignments.id, asteroidId: asteroidAssignments.asteroidId })
    .from(asteroidAssignments)
    .where(
      and(eq(asteroidAssignments.stationId, stationId), gt(asteroidAssignments.waitingAmount, 0))
    )
    .orderBy(asteroidAssignments.assignedAt, asteroidAssignments.id);
}

export async function updateAsteroidAssignment(
  tx: Tx,
  id: string,
  values: Partial<typeof asteroidAssignments.$inferInsert>
) {
  await tx.update(asteroidAssignments).set(values).where(eq(asteroidAssignments.id, id));
}

export async function deleteAsteroidAssignment(tx: Tx, id: string) {
  await tx.delete(asteroidAssignments).where(eq(asteroidAssignments.id, id));
}

export async function hasAsteroidAssignments(db: QueryDb, asteroidId: string) {
  const [row] = await db
    .select({ id: asteroidAssignments.id })
    .from(asteroidAssignments)
    .where(eq(asteroidAssignments.asteroidId, asteroidId))
    .limit(1);
  return row !== undefined;
}

/** Deletes an asteroid whose veins are empty and counts it on that day; a missing one counts nothing. */
export async function deleteMinedOutAsteroid(tx: Tx, id: string, day: string) {
  const [veins] = await tx
    .select({ units: sql`coalesce(sum(${asteroidVeins.initialAmount}), 0)`.mapWith(Number) })
    .from(asteroidVeins)
    .where(eq(asteroidVeins.asteroidId, id));
  const [deleted] = await tx
    .delete(asteroids)
    .where(eq(asteroids.id, id))
    .returning({ kind: asteroids.kind });
  if (!deleted) return;
  await tx
    .insert(minedOutAsteroids)
    .values({ day, kind: deleted.kind, asteroids: 1, units: veins?.units ?? 0 })
    .onConflictDoUpdate({
      target: [minedOutAsteroids.day, minedOutAsteroids.kind],
      set: {
        asteroids: sql`${minedOutAsteroids.asteroids} + 1`,
        units: sql`${minedOutAsteroids.units} + excluded.units`,
      },
    });
}

export function listAsteroidAssignmentsByStations(db: QueryDb, stationIds: string[]) {
  return db
    .select()
    .from(asteroidAssignments)
    .where(inArray(asteroidAssignments.stationId, stationIds));
}

/** One row per visible vein of every asteroid in any of the chunk ranges. */
export function listAsteroidVeinsInChunks(
  db: QueryDb,
  bounds: readonly ChunkBounds[],
  resourceKeys: VisibleResources
) {
  return db
    .select({
      id: asteroids.id,
      x: asteroids.x,
      y: asteroids.y,
      size: asteroids.size,
      kind: asteroids.kind,
      resourceKey: asteroidVeins.resourceKey,
      remainingAmount: asteroidVeins.remainingAmount,
    })
    .from(asteroids)
    .innerJoin(asteroidVeins, eq(asteroidVeins.asteroidId, asteroids.id))
    .where(
      and(
        or(inArray(asteroidVeins.resourceKey, [...resourceKeys]), ne(asteroids.kind, 'asteroid')),
        or(
          ...bounds.map((bound) =>
            and(
              between(asteroids.chunkX, bound.minChunkX, bound.maxChunkX),
              between(asteroids.chunkY, bound.minChunkY, bound.maxChunkY)
            )
          )
        )
      )
    );
}

/**
 * Asteroids, wrecks and debris fields per kind and size: by who has ships assigned to them, and the
 * units in their veins now and at the start. Groups without any are missing.
 * known-limit: scans every standing asteroid; keep daily sums per sector once it is slow.
 */
export function countObjectsByMiner(db: QueryDb) {
  const mined = db
    .select({ id: asteroids.id, kind: asteroids.kind, size: asteroids.size, ...ownerFlags() })
    .from(asteroids)
    .leftJoin(asteroidAssignments, eq(asteroidAssignments.asteroidId, asteroids.id))
    .leftJoin(stations, eq(stations.id, asteroidAssignments.stationId))
    .leftJoin(users, eq(users.id, stations.userId))
    .groupBy(asteroids.id)
    .as('mined');
  const units = db
    .select({
      asteroidId: asteroidVeins.asteroidId,
      left: sum(asteroidVeins.remainingAmount).as('units_left'),
      atStart: sum(asteroidVeins.initialAmount).as('units_at_start'),
    })
    .from(asteroidVeins)
    .groupBy(asteroidVeins.asteroidId)
    .as('units');
  return db
    .select({
      kind: mined.kind,
      size: mined.size,
      ...ownerShare(mined),
      unitsLeft: sql`coalesce(sum(${units.left}), 0)`.mapWith(Number),
      unitsAtStart: sql`coalesce(sum(${units.atStart}), 0)`.mapWith(Number),
    })
    .from(mined)
    .leftJoin(units, eq(units.asteroidId, mined.id))
    .groupBy(mined.kind, mined.size);
}

/** Ships assigned to asteroids, wrecks and debris fields per kind; kinds without any are missing. */
export function sumAssignedShips(db: QueryDb) {
  return db
    .select({ kind: asteroids.kind, ...playersAndBots(asteroidAssignments.assignedAmount) })
    .from(asteroidAssignments)
    .innerJoin(asteroids, eq(asteroids.id, asteroidAssignments.asteroidId))
    .innerJoin(stations, eq(stations.id, asteroidAssignments.stationId))
    .innerJoin(users, eq(users.id, stations.userId))
    .groupBy(asteroids.kind);
}

export function listAsteroidsByIds(db: QueryDb, ids: string[]) {
  return db
    .select({
      id: asteroids.id,
      x: asteroids.x,
      y: asteroids.y,
      kind: asteroids.kind,
      size: asteroids.size,
    })
    .from(asteroids)
    .where(inArray(asteroids.id, ids));
}

/** Everything mined out so far per kind; kinds without any are missing. */
export function sumMinedOutByKind(db: QueryDb) {
  return db
    .select({
      kind: minedOutAsteroids.kind,
      asteroids: sum(minedOutAsteroids.asteroids).mapWith(Number),
      units: sum(minedOutAsteroids.units).mapWith(Number),
    })
    .from(minedOutAsteroids)
    .groupBy(minedOutAsteroids.kind);
}
