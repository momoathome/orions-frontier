import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { required } from '@orions-frontier/shared';
import { ownerFlags, ownerShare } from '../../../lib/db/by-owner.js';
import type { getDb, QueryDb } from '../../../lib/db/index.js';
import { sectors } from '../../../lib/db/schema/sectors.js';
import { stations } from '../../../lib/db/schema/stations.js';
import { users } from '../../../lib/db/schema/users.js';

/** Narrowed db so world generation can pass a transaction or a stub. */
type InsertDb = Pick<ReturnType<typeof getDb>, 'insert'>;
type SelectDb = Pick<ReturnType<typeof getDb>, 'select'>;
type ExecuteDb = Pick<ReturnType<typeof getDb>, 'execute'>;

export interface SectorSize {
  WIDTH: number;
  HEIGHT: number;
}

/** Returns the new sector's id, or undefined if its coordinates are already taken. */
export async function insertSectorIfAbsent(db: InsertDb, values: typeof sectors.$inferInsert) {
  const [created] = await db
    .insert(sectors)
    .values(values)
    .onConflictDoNothing({ target: [sectors.sectorX, sectors.sectorY] })
    .returning({ id: sectors.id });
  return created;
}

export async function findSectorByCoordinates(db: SelectDb, sectorX: number, sectorY: number) {
  const [row] = await db
    .select()
    .from(sectors)
    .where(and(eq(sectors.sectorX, sectorX), eq(sectors.sectorY, sectorY)))
    .limit(1);
  return row;
}

export function listSectorCoordinates(db: SelectDb) {
  return db.select({ sectorX: sectors.sectorX, sectorY: sectors.sectorY }).from(sectors);
}

/** Every sector with its public scenery, for the map. */
export function listSectorsWithFeatures(db: SelectDb) {
  return db
    .select({ sectorX: sectors.sectorX, sectorY: sectors.sectorY, features: sectors.features })
    .from(sectors);
}

/** Undiscovered coordinates next to known sectors, nearest to `origin` first. */
export async function listFrontierCoordinates(
  db: ExecuteDb,
  origin: { x: number; y: number },
  sectorSize: SectorSize,
  limit: number
): Promise<{ sectorX: number; sectorY: number }[]> {
  return db.execute(sql<{ sectorX: number; sectorY: number }>`
    with candidates as (
      select distinct
        s.sector_x + direction.dx as "sectorX",
        s.sector_y + direction.dy as "sectorY"
      from ${sectors} s
      cross join (values (1, 0), (-1, 0), (0, 1), (0, -1)) as direction(dx, dy)
      where not exists (
        select 1
        from ${sectors} existing
        where existing.sector_x = s.sector_x + direction.dx
          and existing.sector_y = s.sector_y + direction.dy
      )
    )
    select "sectorX", "sectorY"
    from candidates
    order by
      power("sectorX"::double precision * ${sectorSize.WIDTH} - ${origin.x}, 2) +
      power("sectorY"::double precision * ${sectorSize.HEIGHT} - ${origin.y}, 2),
      "sectorY",
      "sectorX"
    limit ${limit}
  `);
}

/** True if no sector exists at the coordinates but one borders it. */
export async function isUnknownFrontierCoordinate(
  db: ExecuteDb,
  sectorX: number,
  sectorY: number
): Promise<boolean> {
  const rows = await db.execute(sql<{ found: number }>`
    select 1 as found
    where not exists (
      select 1 from ${sectors}
      where ${sectors.sectorX} = ${sectorX} and ${sectors.sectorY} = ${sectorY}
    ) and exists (
      select 1 from ${sectors}
      where abs(${sectors.sectorX} - ${sectorX}) + abs(${sectors.sectorY} - ${sectorY}) = 1
    )
  `);
  return rows.length > 0;
}

/** Known sectors nearest to `origin` first. */
export function listNearestSectors(
  db: QueryDb,
  origin: { x: number; y: number },
  sectorSize: SectorSize,
  limit: number
) {
  return db
    .select()
    .from(sectors)
    .orderBy(
      sql`power(${sectors.sectorX}::double precision * ${sectorSize.WIDTH} - ${origin.x}, 2) + power(${sectors.sectorY}::double precision * ${sectorSize.HEIGHT} - ${origin.y}, 2)`,
      asc(sectors.sectorY),
      asc(sectors.sectorX)
    )
    .limit(limit);
}

/** Unlocked sectors by whose standing stations are in them; who unlocked one is not stored. */
export async function countSectorsByInhabitant(db: QueryDb) {
  const inhabited = db
    .select(ownerFlags())
    .from(sectors)
    .leftJoin(stations, and(eq(stations.sectorId, sectors.id), isNull(stations.destroyedAt)))
    .leftJoin(users, eq(users.id, stations.userId))
    .groupBy(sectors.id)
    .as('inhabited');
  const [row] = await db.select(ownerShare(inhabited)).from(inhabited);
  return required(row, 'sector count');
}
