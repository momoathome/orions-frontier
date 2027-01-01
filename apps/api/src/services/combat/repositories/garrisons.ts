import { and, eq, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { required } from '@orions-frontier/shared';
import { playersAndBots } from '../../../lib/db/by-owner.js';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { allianceMembers } from '../../../lib/db/schema/alliances.js';
import { stationGarrisons } from '../../../lib/db/schema/combat-missions.js';
import { spacecraftTrips } from '../../../lib/db/schema/spacecraft-trips.js';
import { stations } from '../../../lib/db/schema/stations.js';
import { users } from '../../../lib/db/schema/users.js';

export type GarrisonRow = typeof stationGarrisons.$inferSelect;

export async function insertGarrison(tx: Tx, values: typeof stationGarrisons.$inferInsert) {
  const [row] = await tx.insert(stationGarrisons).values(values).returning();
  return required(row, 'garrison');
}

export async function updateGarrison(
  tx: Tx,
  id: string,
  values: Partial<Pick<GarrisonRow, 'fleet' | 'status' | 'tripId' | 'homeStationId'>>
) {
  await tx.update(stationGarrisons).set(values).where(eq(stationGarrisons.id, id));
}

export async function deleteGarrison(tx: Tx, id: string) {
  await tx.delete(stationGarrisons).where(eq(stationGarrisons.id, id));
}

export async function findGarrisonByTripForUpdate(tx: Tx, tripId: string) {
  const [row] = await tx
    .select()
    .from(stationGarrisons)
    .where(eq(stationGarrisons.tripId, tripId))
    .for('update');
  return row;
}

export async function findGarrison(db: QueryDb, id: string) {
  const [row] = await db.select().from(stationGarrisons).where(eq(stationGarrisons.id, id));
  return row;
}

export async function findGarrisonForUpdate(tx: Tx, id: string) {
  const [row] = await tx
    .select()
    .from(stationGarrisons)
    .where(eq(stationGarrisons.id, id))
    .for('update');
  return row;
}

/** Garrisons defending this station now, locked for the battle. */
export function listStationedGarrisonsForUpdate(tx: Tx, hostStationId: string) {
  return tx
    .select()
    .from(stationGarrisons)
    .where(
      and(
        eq(stationGarrisons.hostStationId, hostStationId),
        eq(stationGarrisons.status, 'stationed')
      )
    )
    .orderBy(stationGarrisons.id)
    .for('update');
}

export function listStationedGarrisonsByHomeForUpdate(tx: Tx, homeStationId: string) {
  return tx
    .select()
    .from(stationGarrisons)
    .where(
      and(
        eq(stationGarrisons.homeStationId, homeStationId),
        eq(stationGarrisons.status, 'stationed')
      )
    )
    .orderBy(stationGarrisons.id)
    .for('update');
}

const hosts = alias(stations, 'host_station');
const hostUsers = alias(users, 'host_user');
const ownerMemberships = alias(allianceMembers, 'owner_membership');
const hostMemberships = alias(allianceMembers, 'host_membership');

/** Garrisons the user sent, and those at the user's stations, with names and the current leg. */
export function listGarrisonsOfUser(db: QueryDb, userId: string) {
  return db
    .select({
      garrison: stationGarrisons,
      ownerName: users.username,
      hostUserId: hosts.userId,
      hostName: hostUsers.username,
      hostStationName: hosts.name,
      departedAt: spacecraftTrips.departedAt,
      arrivesAt: spacecraftTrips.arrivesAt,
    })
    .from(stationGarrisons)
    .innerJoin(users, eq(users.id, stationGarrisons.ownerUserId))
    .innerJoin(hosts, eq(hosts.id, stationGarrisons.hostStationId))
    .innerJoin(hostUsers, eq(hostUsers.id, hosts.userId))
    .leftJoin(spacecraftTrips, eq(spacecraftTrips.id, stationGarrisons.tripId))
    .where(or(eq(stationGarrisons.ownerUserId, userId), eq(hosts.userId, userId)))
    .orderBy(stationGarrisons.createdAt, stationGarrisons.id);
}

/** Stationed garrisons whose host fell or belongs to neither the owner nor an ally: due to fly home. */
export function listOrphanedGarrisonIds(db: QueryDb) {
  return db
    .select({ id: stationGarrisons.id })
    .from(stationGarrisons)
    .innerJoin(hosts, eq(hosts.id, stationGarrisons.hostStationId))
    .leftJoin(ownerMemberships, eq(ownerMemberships.userId, stationGarrisons.ownerUserId))
    .leftJoin(hostMemberships, eq(hostMemberships.userId, hosts.userId))
    .where(
      and(
        eq(stationGarrisons.status, 'stationed'),
        sql`(${hosts.destroyedAt} is not null or (${hosts.userId} <> ${stationGarrisons.ownerUserId} and (${ownerMemberships.allianceId} is null or ${hostMemberships.allianceId} is null or ${ownerMemberships.allianceId} <> ${hostMemberships.allianceId})))`
      )
    );
}

/** Fleets stationed at an own or allied station and their ships, by owner. */
export async function countStationedGarrisons(db: QueryDb) {
  const ships = sql`(select sum(value::int) from jsonb_each_text(${stationGarrisons.fleet}))`;
  const [row] = await db
    .select({ fleets: playersAndBots(), ships: playersAndBots(ships) })
    .from(stationGarrisons)
    .innerJoin(users, eq(users.id, stationGarrisons.ownerUserId))
    .where(eq(stationGarrisons.status, 'stationed'));
  return required(row, 'garrison count');
}
