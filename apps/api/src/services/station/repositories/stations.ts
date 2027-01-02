import {
  and,
  asc,
  between,
  count,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  sql,
  type SQL,
} from 'drizzle-orm';
import { required } from '@orions-frontier/shared';
import { playersAndBots } from '../../../lib/db/by-owner.js';
import type { getDb, QueryDb, Tx } from '../../../lib/db/index.js';
import { asteroids } from '../../../lib/db/schema/asteroids.js';
import { botControllers } from '../../../lib/db/schema/bot-controllers.js';
import { sectors } from '../../../lib/db/schema/sectors.js';
import { stationBuildings } from '../../../lib/db/schema/station-buildings.js';
import { stationSpacecrafts } from '../../../lib/db/schema/station-spacecrafts.js';
import { stations } from '../../../lib/db/schema/stations.js';
import { userResearch } from '../../../lib/db/schema/user-research.js';
import { users } from '../../../lib/db/schema/users.js';

export type StationRow = typeof stations.$inferSelect;

interface ChunkBounds {
  minChunkX: number;
  maxChunkX: number;
  minChunkY: number;
  maxChunkY: number;
}

/** Narrowed db so scanner checks can run on a transaction or a stub. */
type SelectDb = Pick<ReturnType<typeof getDb>, 'select'>;

export async function findStation(db: QueryDb, id: string) {
  const [row] = await db.select().from(stations).where(eq(stations.id, id)).limit(1);
  return row;
}

/** The station, unless it was destroyed. */
export async function findActiveStation(db: QueryDb, id: string) {
  const [row] = await db
    .select()
    .from(stations)
    .where(and(eq(stations.id, id), isNull(stations.destroyedAt)))
    .limit(1);
  return row;
}

export async function updateStation(
  tx: Tx,
  id: string,
  values: Partial<typeof stations.$inferInsert>
) {
  await tx.update(stations).set(values).where(eq(stations.id, id));
}

/** The user's station, unless it was destroyed. */
export async function findOwnedStation(db: QueryDb, stationId: string, userId: string) {
  const [row] = await db
    .select()
    .from(stations)
    .where(
      and(eq(stations.id, stationId), eq(stations.userId, userId), isNull(stations.destroyedAt))
    )
    .limit(1);
  return row;
}

/** Locks the user's station, unless it was destroyed. */
export async function findOwnedStationForUpdate(tx: Tx, stationId: string, userId: string) {
  const [row] = await tx
    .select()
    .from(stations)
    .where(
      and(eq(stations.id, stationId), eq(stations.userId, userId), isNull(stations.destroyedAt))
    )
    .for('no key update');
  return row;
}

/** Every station that still stands, the oldest first, with its owner and whether a bot controls them. */
export function listActiveStationOwners(db: QueryDb) {
  return db
    .select({
      stationId: stations.id,
      name: stations.name,
      userId: users.id,
      username: users.username,
      role: users.role,
      joinedAt: users.createdAt,
      lastSeenAt: users.lastSeenAt,
      botUserId: botControllers.userId,
      x: stations.x,
      y: stations.y,
    })
    .from(stations)
    .innerJoin(users, eq(users.id, stations.userId))
    .leftJoin(botControllers, eq(botControllers.userId, users.id))
    .where(isNull(stations.destroyedAt))
    .orderBy(asc(stations.createdAt), asc(stations.id));
}

/** The user's stations with their scanner level (destroyed stations included). */
export function listScannerStationsByUser(db: SelectDb, userId: string) {
  return db
    .select({
      stationId: stations.id,
      x: stations.x,
      y: stations.y,
      level: stationBuildings.level,
    })
    .from(stations)
    .innerJoin(
      stationBuildings,
      and(eq(stationBuildings.stationId, stations.id), eq(stationBuildings.buildingKey, 'scanner'))
    )
    .where(eq(stations.userId, userId));
}

// NO KEY UPDATE: station ids never change and rows are never deleted, so child FK checks may pass.
export async function findStationForUpdate(tx: Tx, id: string) {
  const [row] = await tx.select().from(stations).where(eq(stations.id, id)).for('no key update');
  return row;
}

/** The user's stations that were not destroyed, oldest first. */
export function listActiveStationsByUser(db: QueryDb, userId: string) {
  return db
    .select()
    .from(stations)
    .where(and(eq(stations.userId, userId), isNull(stations.destroyedAt)))
    .orderBy(asc(stations.createdAt), asc(stations.id));
}

/** One row per station the user ever founded, destroyed ones included. */
export function listStationDestroyedAtByUser(db: QueryDb, userId: string) {
  return db
    .select({ destroyedAt: stations.destroyedAt })
    .from(stations)
    .where(eq(stations.userId, userId));
}

/** The user's station in that sector, unless it was destroyed. */
export async function findOwnedStationInSector(db: QueryDb, userId: string, sectorId: string) {
  const [row] = await db
    .select()
    .from(stations)
    .where(
      and(
        eq(stations.userId, userId),
        eq(stations.sectorId, sectorId),
        isNull(stations.destroyedAt)
      )
    )
    .limit(1);
  return row;
}

/** Serializes station founding for the rest of the transaction. */
export async function lockStationCreation(tx: Tx) {
  await tx.execute(sql`select pg_advisory_xact_lock(1869772101)`);
}

export async function insertStation(tx: Tx, values: typeof stations.$inferInsert) {
  const [row] = await tx.insert(stations).values(values).returning();
  return row;
}

/** Standing stations in the chunk range with owner protection, bot flag and integrity (and its cap). */
export function listStationsInChunks(db: QueryDb, bounds: ChunkBounds) {
  return db
    .select({
      id: stations.id,
      userId: stations.userId,
      name: stations.name,
      x: stations.x,
      y: stations.y,
      botUserId: botControllers.userId,
      ownerName: users.username,
      ownerCreatedAt: users.createdAt,
      protectedUntil: users.protectedUntil,
      attackProtectionBrokenAt: users.attackProtectionBrokenAt,
      integrity: stations.integrity,
      integrityUpdatedAt: stations.integrityUpdatedAt,
      structuralReinforcement: userResearch.level,
    })
    .from(stations)
    .innerJoin(users, eq(users.id, stations.userId))
    .leftJoin(botControllers, eq(botControllers.userId, stations.userId))
    .leftJoin(
      userResearch,
      and(
        eq(userResearch.userId, stations.userId),
        eq(userResearch.technologyKey, 'structural_reinforcement')
      )
    )
    .where(
      and(
        between(stations.chunkX, bounds.minChunkX, bounds.maxChunkX),
        between(stations.chunkY, bounds.minChunkY, bounds.maxChunkY),
        isNull(stations.destroyedAt)
      )
    );
}

/**
 * Positions of the user's standing station and the asteroid, with the station's free ships of
 * that type; undefined if any of the three is missing.
 */
export async function findMiningRoute(
  db: QueryDb,
  params: { stationId: string; userId: string; spacecraftKey: string; asteroidId: string }
) {
  const { stationId, userId, spacecraftKey, asteroidId } = params;
  const [row] = await db
    .select({
      stationX: stations.x,
      stationY: stations.y,
      asteroidX: asteroids.x,
      asteroidY: asteroids.y,
      available: sql<number>`${stationSpacecrafts.amount} - ${stationSpacecrafts.lockedAmount}`,
    })
    .from(stations)
    .innerJoin(
      stationSpacecrafts,
      and(
        eq(stationSpacecrafts.stationId, stations.id),
        eq(stationSpacecrafts.spacecraftKey, spacecraftKey)
      )
    )
    .innerJoin(asteroids, eq(asteroids.id, asteroidId))
    .where(
      and(eq(stations.id, stationId), eq(stations.userId, userId), isNull(stations.destroyedAt))
    )
    .limit(1);
  return row;
}

/** Positions of the user's other stations that still stand. */
export function listOtherActiveStationPositionsByUser(
  db: QueryDb,
  userId: string,
  exceptStationId: string
) {
  return db
    .select({ id: stations.id, x: stations.x, y: stations.y })
    .from(stations)
    .where(
      and(
        eq(stations.userId, userId),
        ne(stations.id, exceptStationId),
        isNull(stations.destroyedAt)
      )
    );
}

/** The user's standing station with its sector coordinates. */
export async function findOwnedStationWithSector(db: QueryDb, stationId: string, userId: string) {
  const [row] = await db
    .select({
      id: stations.id,
      x: stations.x,
      y: stations.y,
      sectorX: sectors.sectorX,
      sectorY: sectors.sectorY,
    })
    .from(stations)
    .innerJoin(sectors, eq(stations.sectorId, sectors.id))
    .where(
      and(eq(stations.id, stationId), eq(stations.userId, userId), isNull(stations.destroyedAt))
    )
    .limit(1);
  return row;
}

/** Locks the user's standing station, with its sector coordinates. */
export async function findOwnedStationWithSectorForUpdate(
  tx: Tx,
  stationId: string,
  userId: string
) {
  const [row] = await tx
    .select({
      id: stations.id,
      x: stations.x,
      y: stations.y,
      sectorX: sectors.sectorX,
      sectorY: sectors.sectorY,
    })
    .from(stations)
    .innerJoin(sectors, eq(stations.sectorId, sectors.id))
    .where(
      and(eq(stations.id, stationId), eq(stations.userId, userId), isNull(stations.destroyedAt))
    )
    .for('no key update');
  return row;
}

export function listActiveStationSectorsByUser(db: QueryDb, userId: string) {
  return db
    .select({
      sectorId: stations.sectorId,
      sectorX: sectors.sectorX,
      sectorY: sectors.sectorY,
    })
    .from(stations)
    .innerJoin(sectors, eq(stations.sectorId, sectors.id))
    .where(and(eq(stations.userId, userId), isNull(stations.destroyedAt)));
}

export async function countActiveStationsByUser(db: QueryDb, userId: string) {
  const [{ owned } = { owned: 0 }] = await db
    .select({ owned: count() })
    .from(stations)
    .where(and(eq(stations.userId, userId), isNull(stations.destroyedAt)));
  return owned;
}

export function listActiveStationPositionsInSector(db: QueryDb, sectorId: string) {
  return db
    .select({ x: stations.x, y: stations.y })
    .from(stations)
    .where(and(eq(stations.sectorId, sectorId), isNull(stations.destroyedAt)));
}

/** Every station the user ever founded, destroyed ones included. */
export function listStationIdsByUser(db: QueryDb, userId: string) {
  return db.select({ id: stations.id }).from(stations).where(eq(stations.userId, userId));
}

/** Whether any station row in the sector belongs to a non-bot user. */
export async function hasHumanStationInSector(db: QueryDb, sectorId: string) {
  const [row] = await db
    .select({ id: stations.id })
    .from(stations)
    .innerJoin(users, eq(stations.userId, users.id))
    .where(and(eq(stations.sectorId, sectorId), ne(users.role, 'bot')))
    .limit(1);
  return row !== undefined;
}

/** Bot owners of the sector's station rows. */
export function listBotUserIdsInSector(db: QueryDb, sectorId: string) {
  return db
    .select({ userId: users.id })
    .from(stations)
    .innerJoin(users, eq(stations.userId, users.id))
    .where(and(eq(stations.sectorId, sectorId), eq(users.role, 'bot')));
}

/** The user's active stations with their sector coordinates, ordered by id. */
export function listActiveStationsWithSectorByUser(db: QueryDb, userId: string) {
  return db
    .select({
      id: stations.id,
      userId: stations.userId,
      name: stations.name,
      sectorId: stations.sectorId,
      x: stations.x,
      y: stations.y,
      chunkX: stations.chunkX,
      chunkY: stations.chunkY,
      createdAt: stations.createdAt,
      sectorX: sectors.sectorX,
      sectorY: sectors.sectorY,
    })
    .from(stations)
    .innerJoin(sectors, eq(stations.sectorId, sectors.id))
    .where(and(eq(stations.userId, userId), isNull(stations.destroyedAt)))
    .orderBy(asc(stations.id));
}

const countStations = async (db: QueryDb, condition: SQL) => {
  const [row] = await db
    .select(playersAndBots())
    .from(stations)
    .innerJoin(users, eq(users.id, stations.userId))
    .where(condition);
  return required(row, 'station count');
};
/** Standing stations of players and bots. */
export const countActiveStations = (db: QueryDb) => countStations(db, isNull(stations.destroyedAt));
/** Those of closed accounts included. */
export const countDestroyedStations = (db: QueryDb) =>
  countStations(db, isNotNull(stations.destroyedAt));

const selectStationsWithOwner = (db: QueryDb) =>
  db
    .select({
      id: stations.id,
      name: stations.name,
      x: stations.x,
      y: stations.y,
      owner: { id: users.id, name: users.username, role: users.role },
    })
    .from(stations)
    .innerJoin(users, eq(users.id, stations.userId));

/** Oldest first. */
export function listActiveStationsInSectorWithOwner(db: QueryDb, sectorId: string) {
  return selectStationsWithOwner(db)
    .where(and(eq(stations.sectorId, sectorId), isNull(stations.destroyedAt)))
    .orderBy(asc(stations.createdAt), asc(stations.id));
}

/** Destroyed ones included. */
export function listStationsWithOwnerByIds(db: QueryDb, ids: string[]) {
  return selectStationsWithOwner(db).where(inArray(stations.id, ids));
}
