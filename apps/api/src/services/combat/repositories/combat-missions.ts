import {
  and,
  between,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lt,
  ne,
  or,
  sql,
  sum,
  type SQLWrapper,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { required } from '@orions-frontier/shared';
import { playersAndBots } from '../../../lib/db/by-owner.js';
import { addDays } from '../../../lib/utc-day.js';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { combatMissions } from '../../../lib/db/schema/combat-missions.js';
import { spacecraftTrips } from '../../../lib/db/schema/spacecraft-trips.js';
import { stations } from '../../../lib/db/schema/stations.js';
import { users } from '../../../lib/db/schema/users.js';

export type CombatMissionRow = typeof combatMissions.$inferSelect;

export async function insertCombatMission(tx: Tx, values: typeof combatMissions.$inferInsert) {
  const [row] = await tx.insert(combatMissions).values(values).returning();
  return required(row, 'created');
}

const attackerStations = alias(stations, 'attacker_station');
const attackerUsers = alias(users, 'attacker_user');
const defenderUsers = alias(users, 'defender_user');

/** Missions with both sides' station and player names and the arrival time. */
const selectMissionsWithParties = (db: QueryDb) =>
  db
    .select({
      mission: combatMissions,
      defenderUserId: stations.userId,
      arrivesAt: spacecraftTrips.arrivesAt,
      attacker: {
        userName: attackerUsers.username,
        stationName: attackerStations.name,
        x: attackerStations.x,
        y: attackerStations.y,
      },
      defender: {
        userName: defenderUsers.username,
        stationName: stations.name,
        x: stations.x,
        y: stations.y,
      },
    })
    .from(combatMissions)
    .innerJoin(stations, eq(combatMissions.defenderStationId, stations.id))
    .innerJoin(attackerStations, eq(combatMissions.attackerStationId, attackerStations.id))
    .innerJoin(attackerUsers, eq(combatMissions.userId, attackerUsers.id))
    .innerJoin(defenderUsers, eq(stations.userId, defenderUsers.id))
    .innerJoin(spacecraftTrips, eq(combatMissions.outboundTripId, spacecraftTrips.id));

/** Battles fought at stations of these chunks since `since`, oldest first. */
export function listBattlesInChunks(
  db: QueryDb,
  range: { minChunkX: number; maxChunkX: number; minChunkY: number; maxChunkY: number },
  since: Date
) {
  return selectMissionsWithParties(db)
    .where(
      and(
        gte(spacecraftTrips.arrivesAt, since),
        isNotNull(combatMissions.winner),
        between(stations.chunkX, range.minChunkX, range.maxChunkX),
        between(stations.chunkY, range.minChunkY, range.maxChunkY)
      )
    )
    .orderBy(spacecraftTrips.arrivesAt, combatMissions.id);
}

/**
 * Missions the user flew or defended against, newest first, with both sides' station and player
 * names and the arrival time; `id` narrows it to one mission. `shared` adds the missions of these
 * users created from `since` on (the alliance's reports during the viewer's membership).
 */
export function listCombatMissionsByUser(
  db: QueryDb,
  userId: string,
  {
    since,
    limit,
    offset,
    id,
    shared,
  }: {
    since?: Date;
    limit: number;
    offset: number;
    id?: string;
    shared?: { userIds: string[]; since: Date } | null;
  }
) {
  return (
    selectMissionsWithParties(db)
      .where(
        and(
          or(
            eq(combatMissions.userId, userId),
            eq(stations.userId, userId),
            shared
              ? and(
                  gte(combatMissions.createdAt, shared.since),
                  or(
                    inArray(combatMissions.userId, shared.userIds),
                    inArray(stations.userId, shared.userIds)
                  )
                )
              : undefined
          ),
          since ? gte(combatMissions.createdAt, since) : undefined,
          id ? eq(combatMissions.id, id) : undefined
        )
      )
      // Traveling missions first, so an incoming attack is never pushed off the first page.
      .orderBy(
        desc(sql`${combatMissions.status} = 'traveling'`),
        desc(combatMissions.createdAt),
        desc(combatMissions.id)
      )
      .limit(limit)
      .offset(offset)
  );
}

/**
 * When the last known flight of an attack on the station or from it lands; null without one. A
 * fleet sent from it still has its way home to fly then.
 */
export async function findOpenAttackLandsAt(db: QueryDb, stationId: string): Promise<Date | null> {
  const [row] = await db
    .select({
      at: sql<Date | null>`max(${spacecraftTrips.arrivesAt})`.mapWith(spacecraftTrips.arrivesAt),
    })
    .from(combatMissions)
    .innerJoin(
      spacecraftTrips,
      eq(
        spacecraftTrips.id,
        sql`coalesce(${combatMissions.returnTripId}, ${combatMissions.outboundTripId})`
      )
    )
    .where(
      or(
        and(
          eq(combatMissions.attackerStationId, stationId),
          inArray(combatMissions.status, ['traveling', 'returning'])
        ),
        and(eq(combatMissions.defenderStationId, stationId), eq(combatMissions.status, 'traveling'))
      )
    );
  return row?.at ?? null;
}

/** The mission if this user flies it; not locked. */
export async function findCombatMissionOfAttacker(db: QueryDb, id: string, userId: string) {
  const [row] = await db
    .select()
    .from(combatMissions)
    .where(and(eq(combatMissions.id, id), eq(combatMissions.userId, userId)));
  return row;
}

/** Locks the mission whose outbound trip this is, while it is still traveling. */
export async function findTravelingCombatMissionForUpdate(tx: Tx, outboundTripId: string) {
  const [row] = await tx
    .select()
    .from(combatMissions)
    .where(
      and(eq(combatMissions.outboundTripId, outboundTripId), eq(combatMissions.status, 'traveling'))
    )
    .for('update');
  return row;
}

/** Locks the mission whose return trip this is, while it is still returning. */
export async function findReturningCombatMissionForUpdate(tx: Tx, returnTripId: string) {
  const [row] = await tx
    .select()
    .from(combatMissions)
    .where(
      and(eq(combatMissions.returnTripId, returnTripId), eq(combatMissions.status, 'returning'))
    )
    .for('update');
  return row;
}

export async function updateCombatMission(
  tx: Tx,
  id: string,
  values: Partial<typeof combatMissions.$inferInsert>
) {
  await tx.update(combatMissions).set(values).where(eq(combatMissions.id, id));
}

/** Resolves the mission flying this trip, whatever its status; undefined if none. */
export async function resolveCombatMissionByTrip(
  tx: Tx,
  leg: 'outbound' | 'return',
  tripId: string,
  resolvedAt: Date
) {
  const column = leg === 'outbound' ? combatMissions.outboundTripId : combatMissions.returnTripId;
  const [mission] = await tx
    .update(combatMissions)
    .set({ status: 'resolved', resolvedAt })
    .where(eq(column, tripId))
    .returning();
  return mission;
}

export function listUnresolvedCombatMissionsByUser(db: QueryDb, userId: string) {
  return db
    .select()
    .from(combatMissions)
    .where(and(eq(combatMissions.userId, userId), ne(combatMissions.status, 'resolved')));
}

/** What the user's newest wave with survivors against this station reported, if any. */
export async function findLatestScouting(db: QueryDb, userId: string, defenderStationId: string) {
  const [row] = await db
    .select({ scouting: combatMissions.scouting })
    .from(combatMissions)
    .where(
      and(
        eq(combatMissions.userId, userId),
        eq(combatMissions.defenderStationId, defenderStationId),
        isNotNull(combatMissions.scouting),
        // A wiped-out wave saw the target but brought nothing home.
        lt(combatMissions.attackerLosses, combatMissions.attackerAmount)
      )
    )
    .orderBy(desc(combatMissions.createdAt), desc(combatMissions.id))
    .limit(1);
  return row?.scouting ?? null;
}

/** Whether this attacker fought a battle at one of the defender's stations since `since`. */
export async function hasAttackedSince(
  db: QueryDb,
  attackerId: string,
  defenderId: string,
  since: Date
): Promise<boolean> {
  const rows = await db
    .select({ id: combatMissions.id })
    .from(combatMissions)
    .innerJoin(stations, eq(combatMissions.defenderStationId, stations.id))
    .innerJoin(spacecraftTrips, eq(combatMissions.outboundTripId, spacecraftTrips.id))
    .where(
      and(
        isNotNull(combatMissions.winner),
        gte(spacecraftTrips.arrivesAt, since),
        eq(combatMissions.userId, attackerId),
        eq(stations.userId, defenderId)
      )
    )
    .limit(1);
  return rows.length > 0;
}

/** Totals of the resolved battles these attackers fought against these defenders since `since`. */
export async function sumCombatBetween(
  db: QueryDb,
  attackerIds: string[],
  defenderIds: string[],
  since: Date
) {
  const empty = { attackerLosses: 0, defenderLosses: 0, levelsDestroyed: 0, stationsDestroyed: 0 };
  if (attackerIds.length === 0 || defenderIds.length === 0) return empty;
  const [row] = await db
    .select({
      attackerLosses: sum(combatMissions.attackerLosses).mapWith(Number),
      defenderLosses: sum(combatMissions.defenderLosses).mapWith(Number),
      levelsDestroyed: sum(
        sql`(select sum((lost.value->>'from')::int - (lost.value->>'to')::int)
          from jsonb_each(${combatMissions.levelsLost}) as lost)`
      ).mapWith(Number),
      stationsDestroyed:
        sql<number>`count(*) filter (where ${combatMissions.stationDestroyed})`.mapWith(Number),
    })
    .from(combatMissions)
    .innerJoin(stations, eq(combatMissions.defenderStationId, stations.id))
    .where(
      and(
        isNotNull(combatMissions.winner),
        gte(combatMissions.createdAt, since),
        inArray(combatMissions.userId, attackerIds),
        inArray(stations.userId, defenderIds)
      )
    );
  return {
    attackerLosses: row?.attackerLosses ?? 0,
    defenderLosses: row?.defenderLosses ?? 0,
    levelsDestroyed: row?.levelsDestroyed ?? 0,
    stationsDestroyed: row?.stationsDestroyed ?? 0,
  };
}

/** Both sides of these missions, for the admin panel's history. */
export function listCombatPartiesByIds(db: QueryDb, ids: string[]) {
  if (ids.length === 0) return Promise.resolve([]);
  const party = (user: typeof attackerUsers | typeof defenderUsers) => ({
    id: user.id,
    name: user.username,
    role: user.role,
    status: user.status,
  });
  return db
    .select({
      id: combatMissions.id,
      attacker: party(attackerUsers),
      attackerStation: attackerStations.name,
      defender: party(defenderUsers),
      defenderStation: stations.name,
    })
    .from(combatMissions)
    .innerJoin(stations, eq(combatMissions.defenderStationId, stations.id))
    .innerJoin(attackerStations, eq(combatMissions.attackerStationId, attackerStations.id))
    .innerJoin(attackerUsers, eq(combatMissions.userId, attackerUsers.id))
    .innerJoin(defenderUsers, eq(stations.userId, defenderUsers.id))
    .where(inArray(combatMissions.id, ids));
}

/** Players with a battle at one of their stations within `days` before or after their last visit. */
export async function listPlayersAttackedAroundLastVisit(db: QueryDb, days: number) {
  const lastVisit = sql`coalesce(${defenderUsers.lastSeenAt}, ${defenderUsers.createdAt})`;
  const span = sql`${days} * interval '1 day'`;
  const rows = await db
    .selectDistinct({ userId: stations.userId })
    .from(combatMissions)
    .innerJoin(stations, eq(combatMissions.defenderStationId, stations.id))
    .innerJoin(defenderUsers, eq(stations.userId, defenderUsers.id))
    .innerJoin(spacecraftTrips, eq(combatMissions.outboundTripId, spacecraftTrips.id))
    .where(
      and(
        ne(defenderUsers.role, 'bot'),
        isNotNull(combatMissions.winner),
        between(spacecraftTrips.arrivesAt, sql`${lastVisit} - ${span}`, sql`${lastVisit} + ${span}`)
      )
    );
  return rows.map((row) => row.userId);
}

const battleDay = sql<string>`${spacecraftTrips.arrivesAt}::date::text`;
/** A battle took place on one of these UTC days. */
const foughtOnDays = (from: string, to: string) =>
  and(
    isNotNull(combatMissions.winner),
    // The raw column, so the index on it can be used.
    gte(spacecraftTrips.arrivesAt, new Date(from)),
    lt(spacecraftTrips.arrivesAt, new Date(addDays(to, 1)))
  );
const countWhere = (condition: SQLWrapper) =>
  sql`count(*) filter (where ${condition})`.mapWith(Number);

/** Battles of these UTC days per attacking account, closed ones included. */
export function sumBattlesByAttacker(db: QueryDb, from: string, to: string) {
  return db
    .select({
      userId: attackerUsers.id,
      role: attackerUsers.role,
      battles: count(),
      won: countWhere(eq(combatMissions.winner, 'attacker')),
      shipsSent: sum(combatMissions.attackerAmount).mapWith(Number),
      shipsLost: sum(combatMissions.attackerLosses).mapWith(Number),
      stationsDestroyed: countWhere(combatMissions.stationDestroyed),
    })
    .from(combatMissions)
    .innerJoin(stations, eq(combatMissions.defenderStationId, stations.id))
    .innerJoin(attackerUsers, eq(combatMissions.userId, attackerUsers.id))
    .innerJoin(defenderUsers, eq(stations.userId, defenderUsers.id))
    .innerJoin(spacecraftTrips, eq(combatMissions.outboundTripId, spacecraftTrips.id))
    .where(foughtOnDays(from, to))
    .groupBy(attackerUsers.id);
}

/** The same per account whose station was attacked; the losses include ships of allies there. */
export function sumBattlesByDefender(db: QueryDb, from: string, to: string) {
  return db
    .select({
      userId: defenderUsers.id,
      role: defenderUsers.role,
      battles: count(),
      repelled: countWhere(eq(combatMissions.winner, 'defender')),
      shipsLost: sum(combatMissions.defenderLosses).mapWith(Number),
      stationsLost: countWhere(combatMissions.stationDestroyed),
    })
    .from(combatMissions)
    .innerJoin(stations, eq(combatMissions.defenderStationId, stations.id))
    .innerJoin(attackerUsers, eq(combatMissions.userId, attackerUsers.id))
    .innerJoin(defenderUsers, eq(stations.userId, defenderUsers.id))
    .innerJoin(spacecraftTrips, eq(combatMissions.outboundTripId, spacecraftTrips.id))
    .where(foughtOnDays(from, to))
    .groupBy(defenderUsers.id);
}

/** Players attacked on these UTC days, each with the day of the latest battle. */
export function listLatestAttackDays(db: QueryDb, from: string, to: string) {
  return db
    .select({
      userId: defenderUsers.id,
      closed: sql<boolean>`${defenderUsers.status} = 'inactive'`,
      day: sql<string>`max(${battleDay})`,
    })
    .from(combatMissions)
    .innerJoin(stations, eq(combatMissions.defenderStationId, stations.id))
    .innerJoin(attackerUsers, eq(combatMissions.userId, attackerUsers.id))
    .innerJoin(defenderUsers, eq(stations.userId, defenderUsers.id))
    .innerJoin(spacecraftTrips, eq(combatMissions.outboundTripId, spacecraftTrips.id))
    .where(and(foughtOnDays(from, to), ne(defenderUsers.role, 'bot')))
    .groupBy(defenderUsers.id);
}

/** Attacks on their way out by whom they are aimed at. */
export async function countAttacksByDefender(db: QueryDb) {
  const [row] = await db
    .select(playersAndBots())
    .from(combatMissions)
    .innerJoin(stations, eq(stations.id, combatMissions.defenderStationId))
    .innerJoin(users, eq(users.id, stations.userId))
    .where(eq(combatMissions.status, 'traveling'));
  return required(row, 'attack count');
}
