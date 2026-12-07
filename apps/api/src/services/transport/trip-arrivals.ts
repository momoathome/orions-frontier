import { getDb } from '../../lib/db/index.js';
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
    if (trip.purpose === 'mine' && trip.toType === 'asteroid') {
      await handleMineArrival(tx, trip, context);
    } else if (trip.purpose === 'mining_return' && trip.toType === 'station') {
      events = await handleMiningReturnArrival(tx, trip, context);
    } else if (trip.purpose === 'combat' || trip.purpose === 'combat_return') {
      events = await handleCombatTripArrival(tx, trip, context);
    } else if (trip.purpose === 'relocate') {
      await handleRelocateArrival(tx, trip);
    } else if (trip.purpose === 'support' || trip.purpose === 'support_return') {
      await handleSupportArrival(tx, trip, context);
    } else if (trip.purpose === 'transport') {
      events = await handleTransportArrival(tx, trip, context);
    } else if (trip.purpose === 'transport_return') {
      await handleTransportReturnArrival(tx, trip, context);
    }

    return { settled: true, events };
  });
}
