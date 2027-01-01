import type { ResourceMap } from '@orions-frontier/shared';
import type { Tx } from '../../lib/db/index.js';
import { discardedResources } from '../../lib/completion-events.js';
import { endTripMission } from '../combat/index.js';
import {
  cancelFailingTrip,
  deleteTransportRoute,
  updateTripCargo,
  type TripRow,
} from '../fleet/index.js';
import { endGroupMining } from '../mining/index.js';
import {
  creditStationResources,
  findStationForUpdate,
  findStationSpacecraft,
  listStationSpacecraftIdsByKeys,
  releaseSpacecraftClamped,
} from '../station/index.js';

/**
 * Ends a trip that fails to settle: its ships dock at their station at once, what they carry is
 * stored as far as it fits, and what they flew for ends. Undefined if the trip does not fail (any
 * more), so a landing at the same moment wins or loses as a whole.
 */
export async function bringTripHome(
  tx: Tx,
  tripId: string,
  now: Date
): Promise<{ trip: TripRow; credited: ResourceMap } | undefined> {
  // The trip first, like an arrival.
  const trip = await cancelFailingTrip(tx, tripId);
  if (!trip) return undefined;
  const fleetRow = await findStationSpacecraft(tx, trip.stationSpacecraftId);
  const home = fleetRow && (await findStationForUpdate(tx, fleetRow.stationId));
  if (!home || home.destroyedAt) throw new Error(`Trip ${tripId} has no station to return to`);

  const cargo = trip.cargoManifest ?? {};
  const credited = await creditStationResources(tx, home.id, cargo);
  if (trip.cargoManifest) {
    await updateTripCargo(tx, trip.id, credited, discardedResources(cargo, credited));
  }
  if (trip.purpose === 'mine' || trip.purpose === 'mining_return') {
    await endGroupMining(tx, trip, now);
  }
  if (trip.routeId) await deleteTransportRoute(tx, trip.routeId);
  const ships = await endTripMission(tx, trip, fleetRow.spacecraftKey, now);
  for (const row of await listStationSpacecraftIdsByKeys(tx, home.id, Object.keys(ships))) {
    await releaseSpacecraftClamped(tx, row.id, ships[row.spacecraftKey] ?? 0);
  }
  return { trip, credited };
}
