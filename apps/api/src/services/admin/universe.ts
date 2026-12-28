import {
  flightKinds,
  type FlightKind,
  type FlightsByKind,
  type PlayersAndBots,
} from '@orions-frontier/shared';
import type { QueryDb } from '../../lib/db/index.js';
import { countFlightsByPurpose, type TripRow } from '../fleet/index.js';
import { countMovingWorldMissions } from '../missions/index.js';

const FLIGHT_KIND: Record<TripRow['purpose'], FlightKind> = {
  mine: 'mining',
  mining_return: 'mining',
  transport: 'transport',
  transport_return: 'transport',
  combat: 'attack',
  combat_return: 'attack',
  support: 'support',
  support_return: 'support',
  relocate: 'relocation',
};
export const flightKindOf = (purpose: TripRow['purpose']): FlightKind => FLIGHT_KIND[purpose];

/** A record with an entry for every key. */
export const recordOf = <K extends string, V>(keys: readonly K[], value: (key: K) => V) =>
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- fromEntries loses the key type; every key gets a value.
  Object.fromEntries(keys.map((key) => [key, value(key)])) as Record<K, V>;

/** Flights and ships under way per kind, trips and world missions together. */
export async function loadFlights(db: QueryDb, now: Date): Promise<FlightsByKind> {
  const [trips, missions] = await Promise.all([
    countFlightsByPurpose(db, now),
    countMovingWorldMissions(db),
  ]);
  const flights = [
    ...trips.map((row) => ({ ...row, kind: flightKindOf(row.purpose) })),
    ...missions.map(({ missionType: kind, players, bots }) => ({
      kind,
      flights: { players, bots },
      ships: { players, bots },
    })),
  ];
  const add = (a: PlayersAndBots, b: PlayersAndBots) => ({
    players: a.players + b.players,
    bots: a.bots + b.bots,
  });
  const none = { players: 0, bots: 0 };
  return recordOf(flightKinds, (kind) => {
    const ofKind = flights.filter((row) => row.kind === kind);
    return {
      flights: ofKind.map((row) => row.flights).reduce(add, none),
      ships: ofKind.map((row) => row.ships).reduce(add, none),
    };
  });
}
