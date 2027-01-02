import {
  and,
  asc,
  between,
  count,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQLWrapper,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  required,
  type ResourceKey,
  type ResourceMap,
  type UserRole,
} from '@orions-frontier/shared';
import { playersAndBots } from '../../../lib/db/by-owner.js';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { asteroidAssignments, asteroids } from '../../../lib/db/schema/asteroids.js';
import { botControllers } from '../../../lib/db/schema/bot-controllers.js';
import { combatMissions, stationGarrisons } from '../../../lib/db/schema/combat-missions.js';
import { spacecraftTrips, tripPurposeEnum } from '../../../lib/db/schema/spacecraft-trips.js';
import { stationSpacecrafts } from '../../../lib/db/schema/station-spacecrafts.js';
import { stations } from '../../../lib/db/schema/stations.js';
import { users } from '../../../lib/db/schema/users.js';

export type TripRow = typeof spacecraftTrips.$inferSelect;
export const tripPurposes = tripPurposeEnum.enumValues;

/** Returns the new trip's id. */
export async function insertTrip(tx: Tx, values: typeof spacecraftTrips.$inferInsert) {
  const [row] = await tx
    .insert(spacecraftTrips)
    .values(values)
    .returning({ id: spacecraftTrips.id });
  return required(row, 'trip').id;
}

/** Settles the cargo at the target: what was stored, and what was lost for lack of room. */
export async function updateTripCargo(
  tx: Tx,
  id: string,
  cargoManifest: ResourceMap,
  lost: ResourceMap = {}
) {
  const cargoLost = Object.keys(lost).length > 0 ? lost : null;
  await tx
    .update(spacecraftTrips)
    .set({ cargoManifest, cargoLost })
    .where(eq(spacecraftTrips.id, id));
}

/** Trips still traveling for any assignment on the asteroid. */
export function listTravelingTripsByAsteroid(db: QueryDb, asteroidId: string) {
  return db
    .select({
      id: spacecraftTrips.id,
      assignmentId: spacecraftTrips.assignmentId,
      purpose: spacecraftTrips.purpose,
      groupSize: spacecraftTrips.groupSize,
      departedAt: spacecraftTrips.departedAt,
      arrivesAt: spacecraftTrips.arrivesAt,
      cargoManifest: spacecraftTrips.cargoManifest,
    })
    .from(spacecraftTrips)
    .innerJoin(asteroidAssignments, eq(spacecraftTrips.assignmentId, asteroidAssignments.id))
    .where(
      and(eq(asteroidAssignments.asteroidId, asteroidId), eq(spacecraftTrips.status, 'traveling'))
    );
}

/** Mining returns that reached a station from these fleets since `since`. */
export function listMiningDeliveriesSince(
  db: QueryDb,
  stationSpacecraftIds: string[],
  since: Date
) {
  return db
    .select({
      cargoManifest: spacecraftTrips.cargoManifest,
      arrivesAt: spacecraftTrips.arrivesAt,
    })
    .from(spacecraftTrips)
    .where(
      and(
        inArray(spacecraftTrips.stationSpacecraftId, stationSpacecraftIds),
        eq(spacecraftTrips.status, 'arrived'),
        eq(spacecraftTrips.purpose, 'mining_return'),
        eq(spacecraftTrips.toType, 'station'),
        gte(spacecraftTrips.arrivesAt, since)
      )
    );
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Traveling trips whose path may cross the bounds, with spacecraft, owner and bot flag. */
const targetStations = alias(stations, 'target_stations');

/** Each trip with the fleet it carries (attack, return or garrison leg) and its target's owner. */
export function listTravelingTripsInBounds(db: QueryDb, bounds: WorldBounds) {
  return db
    .select({
      id: spacecraftTrips.id,
      fromX: spacecraftTrips.fromX,
      fromY: spacecraftTrips.fromY,
      toX: spacecraftTrips.toX,
      toY: spacecraftTrips.toY,
      departedAt: spacecraftTrips.departedAt,
      arrivesAt: spacecraftTrips.arrivesAt,
      purpose: spacecraftTrips.purpose,
      groupSize: spacecraftTrips.groupSize,
      warp: spacecraftTrips.warp,
      createdAt: spacecraftTrips.createdAt,
      spacecraftKey: stationSpacecrafts.spacecraftKey,
      userId: stations.userId,
      botUserId: botControllers.userId,
      targetUserId: targetStations.userId,
      attackFleet: combatMissions.attackerFleet,
      attackSurvivors: combatMissions.attackerSurvivors,
      garrisonFleet: stationGarrisons.fleet,
    })
    .from(spacecraftTrips)
    .innerJoin(stationSpacecrafts, eq(spacecraftTrips.stationSpacecraftId, stationSpacecrafts.id))
    .innerJoin(stations, eq(stationSpacecrafts.stationId, stations.id))
    .leftJoin(botControllers, eq(botControllers.userId, stations.userId))
    .leftJoin(
      targetStations,
      and(eq(spacecraftTrips.toType, 'station'), eq(targetStations.id, spacecraftTrips.toId))
    )
    .leftJoin(
      combatMissions,
      or(
        eq(combatMissions.outboundTripId, spacecraftTrips.id),
        eq(combatMissions.returnTripId, spacecraftTrips.id)
      )
    )
    .leftJoin(stationGarrisons, eq(stationGarrisons.tripId, spacecraftTrips.id))
    .where(
      and(
        eq(spacecraftTrips.status, 'traveling'),
        // A trip's position stays on its straight path, so its bounding box must touch the view.
        sql`least(${spacecraftTrips.fromX}, ${spacecraftTrips.toX}) < ${bounds.maxX}`,
        sql`greatest(${spacecraftTrips.fromX}, ${spacecraftTrips.toX}) >= ${bounds.minX}`,
        sql`least(${spacecraftTrips.fromY}, ${spacecraftTrips.toY}) < ${bounds.maxY}`,
        sql`greatest(${spacecraftTrips.fromY}, ${spacecraftTrips.toY}) >= ${bounds.minY}`
      )
    );
}

/** Locks the trips still traveling for these fleet rows. */
export function listTravelingTripsBySpacecraftForUpdate(tx: Tx, stationSpacecraftIds: string[]) {
  return tx
    .select()
    .from(spacecraftTrips)
    .where(
      and(
        inArray(spacecraftTrips.stationSpacecraftId, stationSpacecraftIds),
        eq(spacecraftTrips.status, 'traveling')
      )
    )
    .for('update');
}

export async function cancelTrip(tx: Tx, id: string) {
  await tx.update(spacecraftTrips).set({ status: 'cancelled' }).where(eq(spacecraftTrips.id, id));
}

/** Cancels a trip that is still under way at `now`; undefined once it is due, landed or ended. */
export async function cancelTripBeforeArrival(tx: Tx, id: string, now: Date) {
  const [trip] = await tx
    .update(spacecraftTrips)
    .set({ status: 'cancelled' })
    .where(
      and(
        eq(spacecraftTrips.id, id),
        eq(spacecraftTrips.status, 'traveling'),
        gt(spacecraftTrips.arrivesAt, now)
      )
    )
    .returning();
  return trip;
}

export function listTravelingTripsBySpacecraft(db: QueryDb, stationSpacecraftIds: string[]) {
  return db
    .select()
    .from(spacecraftTrips)
    .where(
      and(
        inArray(spacecraftTrips.stationSpacecraftId, stationSpacecraftIds),
        eq(spacecraftTrips.status, 'traveling')
      )
    );
}

/** Marks a traveling trip arrived; false if another worker or a cancellation got there first. */
export async function claimTripArrival(tx: Tx, id: string) {
  const [claimed] = await tx
    .update(spacecraftTrips)
    .set({ status: 'arrived' })
    .where(and(eq(spacecraftTrips.id, id), eq(spacecraftTrips.status, 'traveling')))
    .returning({ id: spacecraftTrips.id });
  return claimed !== undefined;
}

/** Traveling trips of the stations' fleets, with the station they belong to. */
export function listTravelingTripsByStations(db: QueryDb, stationIds: string[]) {
  return db
    .select({
      id: spacecraftTrips.id,
      stationId: stationSpacecrafts.stationId,
      assignmentId: spacecraftTrips.assignmentId,
      purpose: spacecraftTrips.purpose,
      status: spacecraftTrips.status,
      arrivesAt: spacecraftTrips.arrivesAt,
      toId: spacecraftTrips.toId,
    })
    .from(spacecraftTrips)
    .innerJoin(stationSpacecrafts, eq(spacecraftTrips.stationSpacecraftId, stationSpacecrafts.id))
    .where(
      and(
        inArray(stationSpacecrafts.stationId, stationIds),
        eq(spacecraftTrips.status, 'traveling')
      )
    );
}

/** Traveling trips due by `now`, oldest first, with the owner of the fleet. */
export function listDueTripsWithOwner(db: QueryDb, now: Date) {
  return db
    .select({ trip: spacecraftTrips, userId: stations.userId })
    .from(spacecraftTrips)
    .innerJoin(stationSpacecrafts, eq(spacecraftTrips.stationSpacecraftId, stationSpacecrafts.id))
    .innerJoin(stations, eq(stationSpacecrafts.stationId, stations.id))
    .where(
      and(
        eq(spacecraftTrips.status, 'traveling'),
        lte(spacecraftTrips.arrivesAt, now),
        or(isNull(spacecraftTrips.retryAt), lte(spacecraftTrips.retryAt, now))
      )
    )
    .orderBy(asc(spacecraftTrips.arrivesAt), asc(spacecraftTrips.id));
}

/** Earliest time in (after, now] a traveling trip becomes due, counting its retry; null if none. */
export async function findNextTripDueAt(db: QueryDb, after: Date | null, now: Date) {
  const [row] = await db
    .select({
      // greatest() skips a null retry_at.
      at: sql<Date | null>`min(greatest(${spacecraftTrips.arrivesAt}, ${spacecraftTrips.retryAt}))`.mapWith(
        spacecraftTrips.arrivesAt
      ),
    })
    .from(spacecraftTrips)
    .where(
      and(
        eq(spacecraftTrips.status, 'traveling'),
        lte(spacecraftTrips.arrivesAt, now),
        or(isNull(spacecraftTrips.retryAt), lte(spacecraftTrips.retryAt, now)),
        after
          ? or(gt(spacecraftTrips.arrivesAt, after), gt(spacecraftTrips.retryAt, after))
          : undefined
      )
    );
  return row?.at ?? null;
}

/**
 * Counts a failed settle and waits before the next try: 2, 4, 8 … seconds, at most an hour, so
 * a broken trip stops costing every tick but still completes once its cause is fixed.
 */
export async function recordTripSettleFailure(db: QueryDb, id: string, now: Date) {
  const [row] = await db
    .update(spacecraftTrips)
    .set({
      settleFailures: sql`${spacecraftTrips.settleFailures} + 1`,
      retryAt: sql`${now.toISOString()}::timestamp + least(power(2, ${spacecraftTrips.settleFailures} + 1), 3600) * interval '1 second'`,
    })
    .where(eq(spacecraftTrips.id, id))
    .returning({ settleFailures: spacecraftTrips.settleFailures });
  return row?.settleFailures ?? 0;
}

const isFailing = (id: string) =>
  and(
    eq(spacecraftTrips.id, id),
    eq(spacecraftTrips.status, 'traveling'),
    gt(spacecraftTrips.settleFailures, 0)
  );

/** Lets the next tick try a failing trip again; undefined if it does not fail (any more). */
export async function clearTripRetry(tx: Tx, id: string) {
  const [trip] = await tx
    .update(spacecraftTrips)
    .set({ retryAt: null })
    .where(isFailing(id))
    .returning();
  return trip;
}

/** Ends a failing trip, which nobody else can settle from then on; undefined like above. */
export async function cancelFailingTrip(tx: Tx, id: string) {
  const [trip] = await tx
    .update(spacecraftTrips)
    .set({ status: 'cancelled' })
    .where(isFailing(id))
    .returning();
  return trip;
}

/** The owner and the home station of a trip. */
export async function findTripHome(db: QueryDb, id: string) {
  const [row] = await db
    .select({ userId: stations.userId, stationId: stations.id })
    .from(spacecraftTrips)
    .innerJoin(stationSpacecrafts, eq(spacecraftTrips.stationSpacecraftId, stationSpacecrafts.id))
    .innerJoin(stations, eq(stationSpacecrafts.stationId, stations.id))
    .where(eq(spacecraftTrips.id, id));
  return row;
}

/** Trips and ships in flight per purpose; a group still working at its asteroid has not departed. */
export function countFlightsByPurpose(db: QueryDb, now: Date) {
  return db
    .select({
      purpose: spacecraftTrips.purpose,
      flights: playersAndBots(),
      ships: playersAndBots(spacecraftTrips.groupSize),
    })
    .from(spacecraftTrips)
    .innerJoin(stationSpacecrafts, eq(spacecraftTrips.stationSpacecraftId, stationSpacecrafts.id))
    .innerJoin(stations, eq(stationSpacecrafts.stationId, stations.id))
    .innerJoin(users, eq(users.id, stations.userId))
    .where(and(eq(spacecraftTrips.status, 'traveling'), lte(spacecraftTrips.departedAt, now)))
    .groupBy(spacecraftTrips.purpose);
}

/**
 * Who had ships depart from `since` to `now`; an attack that turned back was sent all the same.
 * known-limit: reads every trip of the period; keep daily flags per account once it is slow.
 */
export function listDeparturesByUser(db: QueryDb, since: Date, now: Date) {
  const any = (condition: SQLWrapper) => sql<boolean>`bool_or(${condition})`;
  return db
    .select({
      userId: stations.userId,
      transport: any(eq(spacecraftTrips.purpose, 'transport')),
      attack: any(eq(spacecraftTrips.purpose, 'combat')),
      warp: any(spacecraftTrips.warp),
    })
    .from(spacecraftTrips)
    .innerJoin(stationSpacecrafts, eq(spacecraftTrips.stationSpacecraftId, stationSpacecrafts.id))
    .innerJoin(stations, eq(stationSpacecrafts.stationId, stations.id))
    .where(
      and(
        between(spacecraftTrips.departedAt, since, now),
        // Always true for these; the arrival has an index, the departure has none.
        gte(spacecraftTrips.arrivesAt, since)
      )
    )
    .groupBy(stations.userId);
}

/**
 * What mining trips that came home from `since` to `now` really credited, per user and resource.
 * known-limit: reads every mining trip of the period; keep daily sums per account once it is slow.
 */
export function sumMinedByUser(db: QueryDb, since: Date, now: Date) {
  const resourceKey = sql<ResourceKey>`cargo.key`;
  return db
    .select({
      userId: stations.userId,
      resourceKey,
      amount: sql`sum(cargo.amount::bigint)`.mapWith(Number),
    })
    .from(spacecraftTrips)
    .innerJoin(stationSpacecrafts, eq(spacecraftTrips.stationSpacecraftId, stationSpacecrafts.id))
    .innerJoin(stations, eq(stationSpacecrafts.stationId, stations.id))
    .crossJoinLateral(sql`jsonb_each_text(${spacecraftTrips.cargoManifest}) as cargo(key, amount)`)
    .where(
      and(
        eq(spacecraftTrips.purpose, 'mining_return'),
        eq(spacecraftTrips.status, 'arrived'),
        between(spacecraftTrips.arrivesAt, since, now)
      )
    )
    .groupBy(stations.userId, resourceKey);
}

const isStuck = (minFailures: number) =>
  and(eq(spacecraftTrips.status, 'traveling'), gte(spacecraftTrips.settleFailures, minFailures));

export async function countStuckTrips(db: QueryDb, minFailures: number) {
  const [row] = await db
    .select({ trips: count() })
    .from(spacecraftTrips)
    .where(isStuck(minFailures));
  return row?.trips ?? 0;
}

/** Trips that keep failing to settle, longest due first, with their owner. */
export function listStuckTrips(db: QueryDb, minFailures: number, limit: number) {
  return db
    .select({
      id: spacecraftTrips.id,
      purpose: spacecraftTrips.purpose,
      failures: spacecraftTrips.settleFailures,
      dueAt: spacecraftTrips.arrivesAt,
      owner: { id: users.id, name: users.username, role: users.role },
    })
    .from(spacecraftTrips)
    .innerJoin(stationSpacecrafts, eq(spacecraftTrips.stationSpacecraftId, stationSpacecrafts.id))
    .innerJoin(stations, eq(stationSpacecrafts.stationId, stations.id))
    .innerJoin(users, eq(users.id, stations.userId))
    .where(isStuck(minFailures))
    .orderBy(asc(spacecraftTrips.arrivesAt), asc(spacecraftTrips.id))
    .limit(limit);
}

/** The user's trips under way, next arrival first, with the station or asteroid they fly to. */
export function listTravelingTripsWithTargetByUser(db: QueryDb, userId: string) {
  return db
    .select({
      id: spacecraftTrips.id,
      purpose: spacecraftTrips.purpose,
      groupSize: spacecraftTrips.groupSize,
      departedAt: spacecraftTrips.departedAt,
      arrivesAt: spacecraftTrips.arrivesAt,
      stationName: targetStations.name,
      asteroid: { x: asteroids.x, y: asteroids.y, kind: asteroids.kind, size: asteroids.size },
    })
    .from(spacecraftTrips)
    .innerJoin(stationSpacecrafts, eq(spacecraftTrips.stationSpacecraftId, stationSpacecrafts.id))
    .innerJoin(stations, eq(stationSpacecrafts.stationId, stations.id))
    .leftJoin(
      targetStations,
      and(eq(spacecraftTrips.toType, 'station'), eq(targetStations.id, spacecraftTrips.toId))
    )
    .leftJoin(
      asteroids,
      and(eq(spacecraftTrips.toType, 'asteroid'), eq(asteroids.id, spacecraftTrips.toId))
    )
    .where(and(eq(stations.userId, userId), eq(spacecraftTrips.status, 'traveling')))
    .orderBy(asc(spacecraftTrips.arrivesAt), asc(spacecraftTrips.id));
}

/** Ships of groups still working at their asteroid, debris field or wreck. */
export async function sumWorkingMiners(db: QueryDb, now: Date) {
  const [row] = await db
    .select(playersAndBots(spacecraftTrips.groupSize))
    .from(spacecraftTrips)
    .innerJoin(stationSpacecrafts, eq(spacecraftTrips.stationSpacecraftId, stationSpacecrafts.id))
    .innerJoin(stations, eq(stationSpacecrafts.stationId, stations.id))
    .innerJoin(users, eq(users.id, stations.userId))
    .where(
      and(
        eq(spacecraftTrips.purpose, 'mining_return'),
        eq(spacecraftTrips.status, 'traveling'),
        gt(spacecraftTrips.departedAt, now)
      )
    );
  return required(row, 'working miners');
}

/** Units per resource in the loads of miners at work or on their way home. */
export function sumMiningLoads(db: QueryDb) {
  const resourceKey = sql<ResourceKey>`cargo.key`;
  return db
    .select({ resourceKey, ...playersAndBots(sql`cargo.amount::bigint`) })
    .from(spacecraftTrips)
    .innerJoin(stationSpacecrafts, eq(spacecraftTrips.stationSpacecraftId, stationSpacecrafts.id))
    .innerJoin(stations, eq(stationSpacecrafts.stationId, stations.id))
    .innerJoin(users, eq(users.id, stations.userId))
    .crossJoinLateral(sql`jsonb_each_text(${spacecraftTrips.cargoManifest}) as cargo(key, amount)`)
    .where(
      and(eq(spacecraftTrips.purpose, 'mining_return'), eq(spacecraftTrips.status, 'traveling'))
    )
    .groupBy(resourceKey);
}

/** Cargo the player's ships brought home in the period, or lost to full storage, per station. */
export function sumArrivedCargo(
  db: QueryDb,
  userId: string,
  period: { since: Date; until: Date },
  cargo: 'cargoManifest' | 'cargoLost',
  purposes: TripRow['purpose'][]
) {
  const resourceKey = sql<ResourceKey>`cargo.key`;
  return db
    .select({
      stationId: spacecraftTrips.toId,
      purpose: spacecraftTrips.purpose,
      resourceKey,
      amount: sql`sum(cargo.amount::numeric)`.mapWith(Number),
    })
    .from(spacecraftTrips)
    .innerJoin(stationSpacecrafts, eq(spacecraftTrips.stationSpacecraftId, stationSpacecrafts.id))
    .innerJoin(stations, eq(stationSpacecrafts.stationId, stations.id))
    .crossJoinLateral(sql`jsonb_each_text(${spacecraftTrips[cargo]}) as cargo(key, amount)`)
    .where(
      and(
        eq(stations.userId, userId),
        eq(spacecraftTrips.status, 'arrived'),
        inArray(spacecraftTrips.purpose, purposes),
        gt(spacecraftTrips.arrivesAt, period.since),
        lte(spacecraftTrips.arrivesAt, period.until)
      )
    )
    .groupBy(spacecraftTrips.toId, spacecraftTrips.purpose, resourceKey);
}

/** Every filter given must match. */
export interface FlightFilter {
  purposes?: TripRow['purpose'][] | undefined;
  roles?: UserRole[] | undefined;
  /** Starts or lands there; the upper borders belong to the next area. */
  area?: { minX: number; maxX: number; minY: number; maxY: number } | undefined;
  departedBy?: Date | undefined;
  minFailures?: number | undefined;
}

const originStations = alias(stations, 'origin_stations');
const originAsteroids = alias(asteroids, 'origin_asteroids');
const targetAsteroids = alias(asteroids, 'target_asteroids');

const matchesFlight = ({ purposes, roles, area, departedBy, minFailures }: FlightFilter) => {
  const inArea = (x: SQLWrapper, y: SQLWrapper) =>
    area &&
    sql`(${x} >= ${area.minX} and ${x} < ${area.maxX} and ${y} >= ${area.minY} and ${y} < ${area.maxY})`;
  return and(
    eq(spacecraftTrips.status, 'traveling'),
    purposes && inArray(spacecraftTrips.purpose, purposes),
    roles && inArray(users.role, roles),
    or(
      inArea(spacecraftTrips.fromX, spacecraftTrips.fromY),
      inArea(spacecraftTrips.toX, spacecraftTrips.toY)
    ),
    departedBy && lte(spacecraftTrips.departedAt, departedBy),
    minFailures === undefined ? undefined : gte(spacecraftTrips.settleFailures, minFailures)
  );
};

export async function countFlights(db: QueryDb, filter: FlightFilter) {
  const [row] = await db
    .select({ flights: count() })
    .from(spacecraftTrips)
    .innerJoin(stationSpacecrafts, eq(spacecraftTrips.stationSpacecraftId, stationSpacecrafts.id))
    .innerJoin(stations, eq(stationSpacecrafts.stationId, stations.id))
    .innerJoin(users, eq(users.id, stations.userId))
    .where(matchesFlight(filter));
  return required(row, 'flight count').flights;
}

/** Trips under way with owner, origin and target, next arrival first. */
export function listFlights(db: QueryDb, filter: FlightFilter, limit: number) {
  return db
    .select({
      id: spacecraftTrips.id,
      purpose: spacecraftTrips.purpose,
      owner: { id: users.id, name: users.username, role: users.role },
      from: { x: spacecraftTrips.fromX, y: spacecraftTrips.fromY },
      fromStation: originStations.name,
      fromAsteroid: {
        x: originAsteroids.x,
        y: originAsteroids.y,
        kind: originAsteroids.kind,
        size: originAsteroids.size,
      },
      to: { x: spacecraftTrips.toX, y: spacecraftTrips.toY },
      toStation: targetStations.name,
      toAsteroid: {
        x: targetAsteroids.x,
        y: targetAsteroids.y,
        kind: targetAsteroids.kind,
        size: targetAsteroids.size,
      },
      ships: spacecraftTrips.groupSize,
      departedAt: spacecraftTrips.departedAt,
      arrivesAt: spacecraftTrips.arrivesAt,
      failures: spacecraftTrips.settleFailures,
      retryAt: spacecraftTrips.retryAt,
    })
    .from(spacecraftTrips)
    .innerJoin(stationSpacecrafts, eq(spacecraftTrips.stationSpacecraftId, stationSpacecrafts.id))
    .innerJoin(stations, eq(stationSpacecrafts.stationId, stations.id))
    .innerJoin(users, eq(users.id, stations.userId))
    .leftJoin(
      originStations,
      and(eq(spacecraftTrips.fromType, 'station'), eq(originStations.id, spacecraftTrips.fromId))
    )
    .leftJoin(
      originAsteroids,
      and(eq(spacecraftTrips.fromType, 'asteroid'), eq(originAsteroids.id, spacecraftTrips.fromId))
    )
    .leftJoin(
      targetStations,
      and(eq(spacecraftTrips.toType, 'station'), eq(targetStations.id, spacecraftTrips.toId))
    )
    .leftJoin(
      targetAsteroids,
      and(eq(spacecraftTrips.toType, 'asteroid'), eq(targetAsteroids.id, spacecraftTrips.toId))
    )
    .where(matchesFlight(filter))
    .orderBy(asc(spacecraftTrips.arrivesAt), asc(spacecraftTrips.id))
    .limit(limit);
}
