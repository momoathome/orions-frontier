import { getDb, type Tx } from '../../lib/db/index.js';
import { recordProgress, type CounterChange } from '../achievements/index.js';
import { findStation } from '../station/index.js';
import { claimTripArrival, type TripRow } from '../fleet/index.js';
import { handleMineArrival, handleMiningReturnArrival } from './trip-handlers.js';
import { handleTransportArrival, handleTransportReturnArrival } from './shipments.js';
import {
  handleCombatTripArrival,
  handleRelocateArrival,
  handleSupportArrival,
} from '../combat/index.js';
import {
  resolveGameExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';
import type { PlaytestCompletionEvent } from '../../lib/completion-events.js';

// Trip Arrivals Service
//
// settleTripArrival   — dispatches a single trip to the correct handler.

export interface TripArrivalResult {
  settled: boolean;
  events: PlaytestCompletionEvent[];
}

/** Every leg flown at warp counts for the owner. */
async function warpProgress(tx: Tx, trip: TripRow): Promise<CounterChange[]> {
  if (!trip.warp) return [];
  // Mines and returns start or end at the own station; an attack only starts there.
  const outbound = trip.fromType === 'station' && !trip.purpose.endsWith('_return');
  const home = await findStation(tx, outbound ? trip.fromId : trip.toId);
  return home ? [{ userId: home.userId, key: 'warp_flights', amount: 1 }] : [];
}

export async function settleTripArrival(
  trip: TripRow,
  contextOrNow?: GameExecutionContext | Date
): Promise<TripArrivalResult> {
  const db = getDb();
  const context = resolveGameExecutionContext(contextOrNow).at(trip.arrivesAt);

  return db.transaction(async (tx) => {
    // Claim the trip atomically. Overlapping scheduler ticks may race each other, and a station
    // destruction may have cancelled it since it was read.
    const claimed = await claimTripArrival(tx, trip.id);

    if (!claimed) return { settled: false, events: [] };

    let events: PlaytestCompletionEvent[] = [];
    const progress = await warpProgress(tx, trip);
    if (trip.purpose === 'mine' && trip.toType === 'asteroid') {
      await handleMineArrival(tx, trip, context);
    } else if (trip.purpose === 'mining_return' && trip.toType === 'station') {
      events = await handleMiningReturnArrival(tx, trip, context);
    } else if (trip.purpose === 'combat' || trip.purpose === 'combat_return') {
      events = await handleCombatTripArrival(tx, trip, context);
    } else if (trip.purpose === 'relocate') {
      await handleRelocateArrival(tx, trip);
    } else if (trip.purpose === 'support' || trip.purpose === 'support_return') {
      progress.push(...(await handleSupportArrival(tx, trip, context)));
    } else if (trip.purpose === 'transport') {
      events = await handleTransportArrival(tx, trip, context);
    } else if (trip.purpose === 'transport_return') {
      await handleTransportReturnArrival(tx, trip, context);
    }

    const unlocked = await recordProgress(tx, trip.arrivesAt, events, progress);
    return { settled: true, events: [...events, ...unlocked] };
  });
}
