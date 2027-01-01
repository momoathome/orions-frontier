import {
  and,
  asc,
  between,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lte,
  max,
  or,
  sql,
  type SQLWrapper,
} from 'drizzle-orm';
import { required, type UserRole, type WorldMissionType } from '@orions-frontier/shared';
import { playersAndBots } from '../../../lib/db/by-owner.js';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { botControllers } from '../../../lib/db/schema/bot-controllers.js';
import { stations } from '../../../lib/db/schema/stations.js';
import { users } from '../../../lib/db/schema/users.js';
import { worldMissions } from '../../../lib/db/schema/world-missions.js';

/** Where a mission flies: the colony's position, else the middle of its sector. */
const targetPosition = (sector: { WIDTH: number; HEIGHT: number }) => ({
  targetX: sql`coalesce(${worldMissions.targetX}, ${worldMissions.targetSectorX} * ${sector.WIDTH})`,
  targetY: sql`coalesce(${worldMissions.targetY}, ${worldMissions.targetSectorY} * ${sector.HEIGHT})`,
});

/**
 * Missions under way whose path may cross the bounds, with their origin position and
 * bot flag. A mission without a colony position flies to `sector` times its sector coordinates.
 */
export function listMovingWorldMissionsInBounds(
  db: QueryDb,
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  sector: { WIDTH: number; HEIGHT: number }
) {
  const { targetX, targetY } = targetPosition(sector);
  return db
    .select({
      id: worldMissions.id,
      fromX: stations.x,
      fromY: stations.y,
      targetSectorX: worldMissions.targetSectorX,
      targetSectorY: worldMissions.targetSectorY,
      targetX: worldMissions.targetX,
      targetY: worldMissions.targetY,
      departedAt: worldMissions.departedAt,
      arrivesAt: worldMissions.arrivesAt,
      warp: worldMissions.warp,
      status: worldMissions.status,
      purpose: worldMissions.missionType,
      spacecraftKey: worldMissions.spacecraftKey,
      userId: worldMissions.userId,
      botUserId: botControllers.userId,
    })
    .from(worldMissions)
    .innerJoin(stations, eq(worldMissions.originStationId, stations.id))
    .leftJoin(botControllers, eq(botControllers.userId, worldMissions.userId))
    .where(
      and(
        eq(worldMissions.status, 'traveling'),
        // The straight path's bounding box must touch the view.
        sql`least(${stations.x}, ${targetX}) < ${bounds.maxX}`,
        sql`greatest(${stations.x}, ${targetX}) >= ${bounds.minX}`,
        sql`least(${stations.y}, ${targetY}) < ${bounds.maxY}`,
        sql`greatest(${stations.y}, ${targetY}) >= ${bounds.minY}`
      )
    );
}

export async function updateWorldMission(
  tx: Tx,
  id: string,
  values: Partial<typeof worldMissions.$inferInsert>
) {
  await tx.update(worldMissions).set(values).where(eq(worldMissions.id, id));
}

export type WorldMissionRow = typeof worldMissions.$inferSelect;

/** Serializes the user's mission starts and arrivals for the rest of the transaction. */
export async function lockUserWorldMissions(tx: Tx, userId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'world-missions:' + userId}))`);
}

/** True if the user already has a mission of that type traveling to the sector. */
export async function hasTravelingWorldMission(
  db: QueryDb,
  params: { userId: string; missionType: WorldMissionType; sectorX: number; sectorY: number }
) {
  const [active] = await db
    .select({ id: worldMissions.id })
    .from(worldMissions)
    .where(
      and(
        eq(worldMissions.userId, params.userId),
        eq(worldMissions.missionType, params.missionType),
        eq(worldMissions.targetSectorX, params.sectorX),
        eq(worldMissions.targetSectorY, params.sectorY),
        eq(worldMissions.status, 'traveling')
      )
    )
    .limit(1);
  return active !== undefined;
}

/** Sectors the user's settlers are flying to. */
export function listSettlerTargetSectors(db: QueryDb, userId: string) {
  return db
    .select({ sectorX: worldMissions.targetSectorX, sectorY: worldMissions.targetSectorY })
    .from(worldMissions)
    .where(
      and(
        eq(worldMissions.userId, userId),
        eq(worldMissions.missionType, 'colonization'),
        eq(worldMissions.status, 'traveling')
      )
    );
}

/** Locks the user's mission, whatever its state. */
export async function findUserWorldMissionForUpdate(tx: Tx, id: string, userId: string) {
  const [mission] = await tx
    .select()
    .from(worldMissions)
    .where(and(eq(worldMissions.id, id), eq(worldMissions.userId, userId)))
    .for('update');
  return mission;
}

export async function insertWorldMission(tx: Tx, values: typeof worldMissions.$inferInsert) {
  const [created] = await tx.insert(worldMissions).values(values).returning();
  return required(created, 'created');
}

/** The user's newest missions first. */
export function listWorldMissionsByUser(
  db: QueryDb,
  userId: string,
  page: { limit: number; offset: number }
) {
  return db
    .select()
    .from(worldMissions)
    .where(eq(worldMissions.userId, userId))
    .orderBy(desc(worldMissions.createdAt), desc(worldMissions.id))
    .limit(page.limit)
    .offset(page.offset);
}

/** Missions under way that arrive by `now` and wait for no retry, oldest first. */
export function listDueWorldMissionIds(db: QueryDb, now: Date) {
  return db
    .select({ id: worldMissions.id, userId: worldMissions.userId })
    .from(worldMissions)
    .where(
      and(
        eq(worldMissions.status, 'traveling'),
        lte(worldMissions.arrivesAt, now),
        or(isNull(worldMissions.retryAt), lte(worldMissions.retryAt, now))
      )
    )
    .orderBy(asc(worldMissions.arrivesAt), asc(worldMissions.id));
}

/** Earliest time in (after, now] a moving mission becomes due, counting its retry; null if none. */
export async function findNextWorldMissionDueAt(db: QueryDb, after: Date | null, now: Date) {
  const [row] = await db
    .select({
      // greatest() skips a null retry_at.
      at: sql<Date | null>`min(greatest(${worldMissions.arrivesAt}, ${worldMissions.retryAt}))`.mapWith(
        worldMissions.arrivesAt
      ),
    })
    .from(worldMissions)
    .where(
      and(
        eq(worldMissions.status, 'traveling'),
        lte(worldMissions.arrivesAt, now),
        or(isNull(worldMissions.retryAt), lte(worldMissions.retryAt, now)),
        after ? or(gt(worldMissions.arrivesAt, after), gt(worldMissions.retryAt, after)) : undefined
      )
    );
  return row?.at ?? null;
}

/**
 * Counts a failed completion and waits before the next try: 2, 4, 8 … seconds, at most an hour,
 * like a trip that fails to settle.
 */
export async function recordWorldMissionFailure(db: QueryDb, id: string, now: Date) {
  const [row] = await db
    .update(worldMissions)
    .set({
      settleFailures: sql`${worldMissions.settleFailures} + 1`,
      retryAt: sql`${now.toISOString()}::timestamp + least(power(2, ${worldMissions.settleFailures} + 1), 3600) * interval '1 second'`,
    })
    .where(eq(worldMissions.id, id))
    .returning({ settleFailures: worldMissions.settleFailures });
  return row?.settleFailures ?? 0;
}

const isFailing = (id: string) =>
  and(
    eq(worldMissions.id, id),
    eq(worldMissions.status, 'traveling'),
    gt(worldMissions.settleFailures, 0)
  );

/** Lets the next tick try a failing mission again; undefined if it does not fail (any more). */
export async function clearWorldMissionRetry(tx: Tx, id: string) {
  const [mission] = await tx
    .update(worldMissions)
    .set({ retryAt: null })
    .where(isFailing(id))
    .returning();
  return mission;
}

/** Ends a failing mission; undefined like above. */
export async function cancelFailingWorldMission(tx: Tx, id: string) {
  const [mission] = await tx
    .update(worldMissions)
    .set({ status: 'cancelled' })
    .where(isFailing(id))
    .returning();
  return mission;
}

/** The owner of a mission and the station it left. */
export async function findWorldMissionHome(db: QueryDb, id: string) {
  const [row] = await db
    .select({ userId: worldMissions.userId, stationId: worldMissions.originStationId })
    .from(worldMissions)
    .where(eq(worldMissions.id, id));
  return row;
}

/** Locks the mission if it is still due; undefined if another worker completed it. */
export async function findDueWorldMissionForUpdate(tx: Tx, id: string, now: Date) {
  const [mission] = await tx
    .select()
    .from(worldMissions)
    .where(
      and(
        eq(worldMissions.id, id),
        eq(worldMissions.status, 'traveling'),
        lte(worldMissions.arrivesAt, now)
      )
    )
    .for('update');
  return mission;
}

export function listMovingWorldMissionsByStations(db: QueryDb, originStationIds: string[]) {
  return db
    .select()
    .from(worldMissions)
    .where(
      and(
        inArray(worldMissions.originStationId, originStationIds),
        eq(worldMissions.status, 'traveling')
      )
    );
}

export async function countArrivedExpeditionsByUser(db: QueryDb, userId: string) {
  const [row] = await db
    .select({ count: count() })
    .from(worldMissions)
    .where(
      and(
        eq(worldMissions.userId, userId),
        eq(worldMissions.missionType, 'expedition'),
        eq(worldMissions.status, 'arrived')
      )
    );
  return row?.count ?? 0;
}

/** Missions of that type still under way. */
export async function countMovingWorldMissionsByUser(
  db: QueryDb,
  userId: string,
  missionType: WorldMissionType
) {
  const [row] = await db
    .select({ count: count() })
    .from(worldMissions)
    .where(
      and(
        eq(worldMissions.userId, userId),
        eq(worldMissions.missionType, missionType),
        eq(worldMissions.status, 'traveling')
      )
    );
  return row?.count ?? 0;
}

/** When the account's drone price is back at its base; null if no launch raised it yet. */
export async function findDronePriceBaseAt(db: QueryDb, userId: string): Promise<Date | null> {
  const [row] = await db
    .select({ at: max(worldMissions.dronePriceBaseAt) })
    .from(worldMissions)
    .where(eq(worldMissions.userId, userId));
  return row?.at ?? null;
}

/** Settlers and drones under way vanish with the account and free their reserved slot. */
export async function deleteWorldMissionsOfUser(tx: Tx, userId: string) {
  await tx.delete(worldMissions).where(eq(worldMissions.userId, userId));
}

/** Missions under way per type; each is one ship. */
export function countMovingWorldMissions(db: QueryDb) {
  return db
    .select({ missionType: worldMissions.missionType, ...playersAndBots() })
    .from(worldMissions)
    .innerJoin(users, eq(users.id, worldMissions.userId))
    .where(eq(worldMissions.status, 'traveling'))
    .groupBy(worldMissions.missionType);
}

/** Who sent an expedition from `since` to `now`. */
export async function listExpeditionUsers(db: QueryDb, since: Date, now: Date) {
  const rows = await db
    .selectDistinct({ userId: worldMissions.userId })
    .from(worldMissions)
    .where(
      and(
        eq(worldMissions.missionType, 'expedition'),
        between(worldMissions.departedAt, since, now)
      )
    );
  return rows.map((row) => row.userId);
}

const isStuck = (minFailures: number) =>
  and(eq(worldMissions.status, 'traveling'), gte(worldMissions.settleFailures, minFailures));

export async function countStuckWorldMissions(db: QueryDb, minFailures: number) {
  const [row] = await db
    .select({ missions: count() })
    .from(worldMissions)
    .where(isStuck(minFailures));
  return row?.missions ?? 0;
}

/** Missions that keep failing to complete, longest due first, with their owner. */
export function listStuckWorldMissions(db: QueryDb, minFailures: number, limit: number) {
  return db
    .select({
      id: worldMissions.id,
      missionType: worldMissions.missionType,
      failures: worldMissions.settleFailures,
      dueAt: worldMissions.arrivesAt,
      owner: { id: users.id, name: users.username, role: users.role },
    })
    .from(worldMissions)
    .innerJoin(users, eq(users.id, worldMissions.userId))
    .where(isStuck(minFailures))
    .orderBy(asc(worldMissions.arrivesAt), asc(worldMissions.id))
    .limit(limit);
}

/** Every filter given must match. */
export interface WorldFlightFilter {
  missionType?: WorldMissionType | undefined;
  roles?: UserRole[] | undefined;
  /** Starts or lands there; the upper borders belong to the next area. */
  area?: { minX: number; maxX: number; minY: number; maxY: number } | undefined;
  minFailures?: number | undefined;
}

const matchesFlight = (
  { missionType, roles, area, minFailures }: WorldFlightFilter,
  sector: { WIDTH: number; HEIGHT: number }
) => {
  const { targetX, targetY } = targetPosition(sector);
  const inArea = (x: SQLWrapper, y: SQLWrapper) =>
    area &&
    sql`(${x} >= ${area.minX} and ${x} < ${area.maxX} and ${y} >= ${area.minY} and ${y} < ${area.maxY})`;
  return and(
    eq(worldMissions.status, 'traveling'),
    missionType && eq(worldMissions.missionType, missionType),
    roles && inArray(users.role, roles),
    or(inArea(stations.x, stations.y), inArea(targetX, targetY)),
    minFailures === undefined ? undefined : gte(worldMissions.settleFailures, minFailures)
  );
};

export async function countWorldFlights(
  db: QueryDb,
  filter: WorldFlightFilter,
  sector: { WIDTH: number; HEIGHT: number }
) {
  const [row] = await db
    .select({ missions: count() })
    .from(worldMissions)
    .innerJoin(users, eq(users.id, worldMissions.userId))
    .innerJoin(stations, eq(stations.id, worldMissions.originStationId))
    .where(matchesFlight(filter, sector));
  return required(row, 'mission count').missions;
}

/** Missions under way with owner, origin and target, next arrival first. */
export function listWorldFlights(
  db: QueryDb,
  filter: WorldFlightFilter,
  sector: { WIDTH: number; HEIGHT: number },
  limit: number
) {
  const { targetX, targetY } = targetPosition(sector);
  return db
    .select({
      id: worldMissions.id,
      missionType: worldMissions.missionType,
      owner: { id: users.id, name: users.username, role: users.role },
      origin: { name: stations.name, x: stations.x, y: stations.y },
      targetSectorX: worldMissions.targetSectorX,
      targetSectorY: worldMissions.targetSectorY,
      to: { x: targetX.mapWith(Number), y: targetY.mapWith(Number) },
      departedAt: worldMissions.departedAt,
      arrivesAt: worldMissions.arrivesAt,
      failures: worldMissions.settleFailures,
      retryAt: worldMissions.retryAt,
    })
    .from(worldMissions)
    .innerJoin(users, eq(users.id, worldMissions.userId))
    .innerJoin(stations, eq(stations.id, worldMissions.originStationId))
    .where(matchesFlight(filter, sector))
    .orderBy(asc(worldMissions.arrivesAt), asc(worldMissions.id))
    .limit(limit);
}
