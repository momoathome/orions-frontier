import { getMiningTripPhase, type UserTrip, type WorldTripPurpose } from '@orions-frontier/shared';

export const MISSION_TITLES: Partial<Record<WorldTripPurpose, string>> = {
  combat: 'Attack fleet en route',
  combat_return: 'Attack fleet returning',
  expedition: 'Expedition',
  colonization: 'Colony ship en route',
  relocate: 'Ships heading home',
  support: 'Support fleet en route',
  support_return: 'Support fleet returning',
  transport: 'Cargo en route',
  transport_return: 'Freighters returning',
};

/** The own station a trip belongs to: where it left from, else where it is headed. */
export function tripStation(trip: UserTrip, ownStationIds: readonly string[]): string {
  return trip.fromType === 'station' && ownStationIds.includes(trip.fromId)
    ? trip.fromId
    : trip.toId;
}

export interface StationTrips {
  /** Ships per phase. */
  mining: { outbound: number; mining: number; returning: number; nextDelivery: number | null };
  /** `startedAt` belongs to the trip that arrives next. */
  missions: {
    purpose: WorldTripPurpose;
    title: string;
    count: number;
    startedAt: number;
    nextAt: number;
  }[];
}

/**
 * A station's trips counted by kind, so thirty mining groups still read as one line. The next
 * delivery is the soonest mining group to land; missions list the soonest arrival per purpose.
 */
export function summarizeStationTrips(
  trips: UserTrip[],
  stationId: string,
  ownStationIds: readonly string[],
  now: number
): StationTrips {
  const mining: StationTrips['mining'] = {
    outbound: 0,
    mining: 0,
    returning: 0,
    nextDelivery: null,
  };
  const missions = new Map<WorldTripPurpose, StationTrips['missions'][number]>();
  for (const trip of trips) {
    const arrivesAt = Date.parse(trip.arrivesAt);
    if (arrivesAt <= now || tripStation(trip, ownStationIds) !== stationId) continue;
    const phase = getMiningTripPhase(
      { purpose: trip.purpose, departedAt: Date.parse(trip.departedAt), arrivesAt },
      now
    );
    if (phase) {
      mining[phase] += trip.groupSize;
      if (trip.purpose === 'mining_return')
        mining.nextDelivery = Math.min(mining.nextDelivery ?? arrivesAt, arrivesAt);
      continue;
    }
    const startedAt = Date.parse(trip.departedAt);
    const entry = missions.get(trip.purpose);
    if (entry) {
      entry.count += 1;
      if (arrivesAt < entry.nextAt) Object.assign(entry, { startedAt, nextAt: arrivesAt });
    } else {
      const title = MISSION_TITLES[trip.purpose] ?? 'Fleet en route';
      missions.set(trip.purpose, {
        purpose: trip.purpose,
        title,
        count: 1,
        startedAt,
        nextAt: arrivesAt,
      });
    }
  }
  return { mining, missions: [...missions.values()].sort((a, b) => a.nextAt - b.nextAt) };
}
