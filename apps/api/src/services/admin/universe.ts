import {
  AsteroidKindSchema,
  AsteroidSizeSchema,
  flightKinds,
  type AdminWorld,
  type DailyTotals,
  type FlightKind,
  type FlightsByKind,
  type MinedObjects,
  type PlayersAndBots,
} from '@orions-frontier/shared';
import type { QueryDb } from '../../lib/db/index.js';
import { countFlightsByPurpose, type TripRow } from '../fleet/index.js';
import { countObjectsByMiner, sumAssignedShips, sumMinedOutByKind } from '../map/index.js';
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

const RETURNING: readonly TripRow['purpose'][] = [
  'mining_return',
  'combat_return',
  'support_return',
  'transport_return',
];
/** A trip on its way: from home, or back to it. */
export const legOf = (purpose: TripRow['purpose']) =>
  RETURNING.includes(purpose) ? ('back' as const) : ('out' as const);

const NONE = { players: 0, bots: 0 };
export const addShares = (a: PlayersAndBots, b: PlayersAndBots): PlayersAndBots => ({
  players: a.players + b.players,
  bots: a.bots + b.bots,
});
export const sumShares = (shares: PlayersAndBots[]) => shares.reduce(addShares, NONE);

/** Flights and ships under way per kind and leg, trips and world missions together. */
export async function loadFlightLegs(db: QueryDb, now: Date): Promise<AdminWorld['flights']> {
  const [trips, missions] = await Promise.all([
    countFlightsByPurpose(db, now),
    countMovingWorldMissions(db),
  ]);
  const flights = [
    ...trips.map((row) => ({ ...row, kind: flightKindOf(row.purpose), leg: legOf(row.purpose) })),
    ...missions.map(({ missionType: kind, players, bots }) => ({
      kind,
      leg: 'out' as const,
      flights: { players, bots },
      ships: { players, bots },
    })),
  ];
  return recordOf(flightKinds, (kind) =>
    recordOf(['out', 'back'], (leg) => {
      const rows = flights.filter((row) => row.kind === kind && row.leg === leg);
      return {
        flights: sumShares(rows.map((row) => row.flights)),
        ships: sumShares(rows.map((row) => row.ships)),
      };
    })
  );
}

/** Flights and ships under way per kind, out and back together. */
export async function loadFlights(db: QueryDb, now: Date): Promise<FlightsByKind> {
  const legs = await loadFlightLegs(db, now);
  return recordOf(flightKinds, (kind) => {
    const { out, back } = legs[kind];
    return {
      flights: addShares(out.flights, back.flights),
      ships: addShares(out.ships, back.ships),
    };
  });
}

export const SALVAGE_KINDS = AsteroidKindSchema.exclude(['asteroid']).options;

const sumObjects = (rows: MinedObjects[]): MinedObjects => {
  const total = (key: keyof MinedObjects) => rows.reduce((sum, row) => sum + row[key], 0);
  return {
    total: total('total'),
    playersOnly: total('playersOnly'),
    botsOnly: total('botsOnly'),
    both: total('both'),
    neither: total('neither'),
    unitsLeft: total('unitsLeft'),
    unitsAtStart: total('unitsAtStart'),
  };
};

/** Standing asteroids per size and in total, and debris and wrecks per kind. */
export async function loadObjects(db: QueryDb) {
  const rows = await countObjectsByMiner(db);
  const asteroids = rows.filter((row) => row.kind === 'asteroid');
  return {
    sizes: recordOf(AsteroidSizeSchema.options, (size) =>
      sumObjects(asteroids.filter((row) => row.size === size))
    ),
    total: sumObjects(asteroids),
    salvage: recordOf(SALVAGE_KINDS, (kind) => sumObjects(rows.filter((row) => row.kind === kind))),
  };
}

/** Mined out per kind since counting began. */
export async function loadMinedOut(db: QueryDb): Promise<DailyTotals['minedOut']> {
  const rows = await sumMinedOutByKind(db);
  return recordOf(AsteroidKindSchema.options, (kind) => {
    const gone = rows.find((row) => row.kind === kind);
    return { asteroids: gone?.asteroids ?? 0, units: gone?.units ?? 0 };
  });
}

/** Ships assigned to asteroids, and to debris and wrecks. */
export async function loadAssignedShips(db: QueryDb) {
  const rows = await sumAssignedShips(db);
  return {
    onAsteroids: sumShares(rows.filter((row) => row.kind === 'asteroid')),
    onSalvage: sumShares(rows.filter((row) => row.kind !== 'asteroid')),
  };
}
