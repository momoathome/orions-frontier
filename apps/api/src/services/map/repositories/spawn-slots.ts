import { aliasedTable, and, asc, eq, isNull, sql } from 'drizzle-orm';
import { required } from '@orions-frontier/shared';
import type { getDb, QueryDb, Tx } from '../../../lib/db/index.js';
import { playersAndBots } from '../../../lib/db/by-owner.js';
import { sectors } from '../../../lib/db/schema/sectors.js';
import { spawnSlots } from '../../../lib/db/schema/spawn-slots.js';
import { stations } from '../../../lib/db/schema/stations.js';
import { users } from '../../../lib/db/schema/users.js';
import { worldMissions } from '../../../lib/db/schema/world-missions.js';

/** A colony ship flying to the slot holds it. */
const reservedSlot = (slot: typeof spawnSlots) =>
  sql<boolean>`exists (select 1 from ${worldMissions} where ${worldMissions.targetSlotId} = ${slot.id} and ${worldMissions.status} = 'traveling')`;
export const reserved = reservedSlot(spawnSlots);

const neighbor = aliasedTable(spawnSlots, 'neighbor_slot');
/** Free slots of the slot's sector, itself included. */
const freeInSector = sql`(select count(*) from ${spawnSlots} neighbor_slot where ${neighbor.sectorId} = ${spawnSlots.sectorId} and ${neighbor.stationId} is null and not ${reservedSlot(neighbor)})`;

export interface FreeSlotFilter {
  slotId?: string | undefined;
  sectorId?: string | undefined;
  /** Only sectors that still have this many free slots after one more is taken. */
  keepFree?: number | undefined;
}

/** Narrowed db so world generation can pass a transaction or a stub. */
type InsertDb = Pick<ReturnType<typeof getDb>, 'insert'>;

export async function insertSpawnSlots(db: InsertDb, rows: (typeof spawnSlots.$inferInsert)[]) {
  await db.insert(spawnSlots).values(rows);
}

/** Free slots (no station, no colony on its way), nearest the world center first, so the first one is the preselection. */
export function listFreeSpawnSlots(db: QueryDb, filter: FreeSlotFilter = {}) {
  const conditions = [isNull(spawnSlots.stationId), sql`not ${reserved}`];
  if (filter.slotId) conditions.push(eq(spawnSlots.id, filter.slotId));
  if (filter.sectorId) conditions.push(eq(spawnSlots.sectorId, filter.sectorId));
  if (filter.keepFree) conditions.push(sql`${freeInSector} > ${filter.keepFree}`);
  return db
    .select({
      slot: spawnSlots,
      sectorSeed: sectors.seed,
      sectorX: sectors.sectorX,
      sectorY: sectors.sectorY,
    })
    .from(spawnSlots)
    .innerJoin(sectors, eq(spawnSlots.sectorId, sectors.id))
    .where(and(...conditions))
    .orderBy(
      sql`${spawnSlots.x}::double precision * ${spawnSlots.x} + ${spawnSlots.y}::double precision * ${spawnSlots.y}`,
      asc(spawnSlots.id)
    );
}

/** Locks one free slot: the given one, else the preselection (of the sector, if given). */
export async function findFreeSpawnSlotForUpdate(tx: Tx, filter: FreeSlotFilter = {}) {
  const [row] = await listFreeSpawnSlots(tx, filter).limit(1).for('update');
  return row;
}

/** The slot row, whatever its state. */
export async function findSpawnSlot(db: QueryDb, id: string) {
  const [slot] = await db.select().from(spawnSlots).where(eq(spawnSlots.id, id));
  return slot;
}

export async function assignSpawnSlot(tx: Tx, slotId: string, stationId: string) {
  await tx.update(spawnSlots).set({ stationId }).where(eq(spawnSlots.id, slotId));
}

/** Frees the station's slots for new stations. */
export async function releaseSpawnSlots(tx: Tx, stationId: string) {
  await tx.update(spawnSlots).set({ stationId: null }).where(eq(spawnSlots.stationId, stationId));
}

/** Every slot with its sector and the public data of the station on it. */
export function listSlotsWithStations(db: QueryDb) {
  return db
    .select({
      id: spawnSlots.id,
      sectorX: sectors.sectorX,
      sectorY: sectors.sectorY,
      x: spawnSlots.x,
      y: spawnSlots.y,
      stationName: stations.name,
      ownerRole: users.role,
      reserved,
    })
    .from(spawnSlots)
    .innerJoin(sectors, eq(spawnSlots.sectorId, sectors.id))
    .leftJoin(stations, eq(spawnSlots.stationId, stations.id))
    .leftJoin(users, eq(stations.userId, users.id))
    .orderBy(asc(sectors.sectorY), asc(sectors.sectorX), asc(spawnSlots.slotIndex));
}

/**
 * Free station slots, and the taken ones by the owner of the station or of the colony ship on its
 * way.
 */
export async function countSpawnSlots(db: QueryDb) {
  const [row] = await db
    .select({
      free: sql`count(*) filter (where ${users.id} is null)`.mapWith(Number),
      ...playersAndBots(),
    })
    .from(spawnSlots)
    .leftJoin(stations, eq(stations.id, spawnSlots.stationId))
    .leftJoin(
      worldMissions,
      and(eq(worldMissions.targetSlotId, spawnSlots.id), eq(worldMissions.status, 'traveling'))
    )
    .leftJoin(users, sql`${users.id} = coalesce(${stations.userId}, ${worldMissions.userId})`);
  const { free, ...taken } = required(row, 'slot count');
  return { free, taken };
}
