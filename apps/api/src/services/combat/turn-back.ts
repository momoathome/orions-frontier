import { required } from '@orions-frontier/shared';
import type { Tx } from '../../lib/db/index.js';
import type { GameExecutionContext } from '../../lib/game-execution-context.js';
import { interpolateWorldPosition } from '../../lib/travel.js';
import { cancelTripBeforeArrival, insertTrip } from '../fleet/index.js';
import { findStationForUpdate } from '../station/index.js';

/**
 * Turns a fleet on its way out around where it is; it flies home for as long as it was out, and
 * spent warp fuel stays spent. Returns the way home, or undefined if the fleet has arrived or its
 * trip ended. Call it before locking the mission or garrison, in the lock order of an arrival.
 */
export async function turnFleetBack(
  tx: Tx,
  outbound: { tripId: string; homeStationId: string; purpose: 'combat_return' | 'support_return' },
  context: GameExecutionContext
): Promise<string | undefined> {
  const { now } = context;
  // Home first, like its destruction, which redirects every trip it finds under this lock.
  const home = required(await findStationForUpdate(tx, outbound.homeStationId), 'home station');
  const trip = await cancelTripBeforeArrival(tx, outbound.tripId, now);
  if (!trip) return undefined;
  const turn = interpolateWorldPosition(trip, now);
  return insertTrip(tx, {
    id: context.nextId('trip'),
    stationSpacecraftId: trip.stationSpacecraftId,
    groupSize: trip.groupSize,
    fromType: 'station',
    fromId: home.id,
    fromX: turn.x,
    fromY: turn.y,
    toType: 'station',
    toId: home.id,
    toX: home.x,
    toY: home.y,
    departedAt: now,
    arrivesAt: new Date(2 * now.getTime() - trip.departedAt.getTime()),
    purpose: outbound.purpose,
    warp: trip.warp,
    cargoManifest: null,
    createdAt: now,
  });
}
