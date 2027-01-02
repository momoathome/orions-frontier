import { eq, inArray, or } from 'drizzle-orm';
import { required } from '@orions-frontier/shared';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { transportRoutes } from '../../../lib/db/schema/transport-routes.js';

export type TransportRouteRow = typeof transportRoutes.$inferSelect;

/** Returns the new route's id. */
export async function insertTransportRoute(tx: Tx, values: typeof transportRoutes.$inferInsert) {
  const [row] = await tx
    .insert(transportRoutes)
    .values(values)
    .returning({ id: transportRoutes.id });
  return required(row, 'transport route').id;
}

export async function findTransportRoute(db: QueryDb, id: string) {
  const [row] = await db.select().from(transportRoutes).where(eq(transportRoutes.id, id));
  return row;
}

export async function findTransportRouteForUpdate(tx: Tx, id: string) {
  const [row] = await tx
    .select()
    .from(transportRoutes)
    .where(eq(transportRoutes.id, id))
    .for('update');
  return row;
}

/** Routes that start at any of these stations. */
export function listTransportRoutesByStations(db: QueryDb, stationIds: string[]) {
  if (stationIds.length === 0) return Promise.resolve([]);
  return db
    .select()
    .from(transportRoutes)
    .where(inArray(transportRoutes.fromStationId, stationIds))
    .orderBy(transportRoutes.createdAt);
}

/** Routes whose freighters a damaged Dock grounded. */
export function listWaitingTransportRoutes(db: QueryDb) {
  return db
    .select({ id: transportRoutes.id, fromStationId: transportRoutes.fromStationId })
    .from(transportRoutes)
    .where(eq(transportRoutes.waiting, true))
    .orderBy(transportRoutes.createdAt, transportRoutes.id);
}

export async function updateTransportRoute(
  tx: Tx,
  id: string,
  values: Partial<typeof transportRoutes.$inferInsert>
) {
  await tx.update(transportRoutes).set(values).where(eq(transportRoutes.id, id));
}

export async function deleteTransportRoute(tx: Tx, id: string) {
  await tx.delete(transportRoutes).where(eq(transportRoutes.id, id));
}

/** Ends every route from or to the station; legs in flight finish and bring their ships home. */
export async function deleteTransportRoutesOfStation(tx: Tx, stationId: string) {
  await tx
    .delete(transportRoutes)
    .where(
      or(eq(transportRoutes.fromStationId, stationId), eq(transportRoutes.toStationId, stationId))
    );
}
