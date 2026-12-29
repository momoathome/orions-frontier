import {
  AppError,
  asteroidName,
  ErrorCode,
  isOneOf,
  WorldMissionTypeSchema,
  type AdminFlight,
  type AdminFlightFilters,
  type AdminFlightPage,
  type UserRole,
} from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { WORLD_CONFIG } from '../../lib/world-config.js';
import { countFlights, listFlights, tripPurposes, type FlightFilter } from '../fleet/index.js';
import { findSectorWithFigures } from '../map/index.js';
import { countWorldFlights, listWorldFlights } from '../missions/index.js';
import { flightKindOf, legOf } from './universe.js';

type TripFlight = Awaited<ReturnType<typeof listFlights>>[number];
type WorldFlight = Awaited<ReturnType<typeof listWorldFlights>>[number];
type SortableFlight = Omit<AdminFlight, 'departedAt' | 'arrivesAt' | 'retryAt'> & {
  departedAt: Date;
  arrivesAt: Date;
  retryAt: Date | null;
};

const fromTrip = (trip: TripFlight): SortableFlight => {
  const { id, owner, ships, departedAt, arrivesAt, failures, retryAt } = trip;
  const nameOf = (station: string | null, asteroid: TripFlight['toAsteroid']) =>
    station ?? (asteroid ? asteroidName(asteroid) : 'An asteroid now gone');
  return {
    id,
    kind: flightKindOf(trip.purpose),
    leg: legOf(trip.purpose),
    owner,
    origin: { name: nameOf(trip.fromStation, trip.fromAsteroid), ...trip.from },
    target: { name: nameOf(trip.toStation, trip.toAsteroid), ...trip.to },
    ships,
    departedAt,
    arrivesAt,
    failures,
    retryAt,
  };
};

const fromMission = (mission: WorldFlight): SortableFlight => {
  const { id, owner, origin, departedAt, arrivesAt, failures, retryAt } = mission;
  return {
    id,
    kind: mission.missionType,
    leg: 'out',
    owner,
    origin,
    target: {
      name: `Sector ${mission.targetSectorX}, ${mission.targetSectorY}`,
      ...mission.to,
    },
    ships: 1,
    departedAt,
    arrivesAt,
    failures,
    retryAt,
  };
};

const ROLES = { players: ['player'], bots: ['bot'] } satisfies Record<string, UserRole[]>;

/** A sector reaches half its size to every side of its middle. */
const areaOf = ({ sectorX, sectorY }: { sectorX: number; sectorY: number }) => {
  const { WIDTH, HEIGHT } = WORLD_CONFIG.SECTOR;
  return {
    minX: (sectorX - 0.5) * WIDTH,
    maxX: (sectorX + 0.5) * WIDTH,
    minY: (sectorY - 0.5) * HEIGHT,
    maxY: (sectorY + 0.5) * HEIGHT,
  };
};

/**
 * One page of the trips and world missions under way, next arrival first. The figures leave out
 * the admin and groups at work; flights that keep failing are listed whoever owns them.
 * known-limit: reads all pages before the asked one from both tables; page in SQL once that is slow.
 */
export async function getFlights(
  { kind, owner, sectorId, failing }: AdminFlightFilters,
  page: { limit: number; offset: number },
  now = gameNow()
): Promise<AdminFlightPage> {
  const db = getDb();
  const sector = sectorId === undefined ? null : await findSectorWithFigures(db, sectorId);
  if (sector === undefined) throw new AppError(ErrorCode.NOT_FOUND, 'No such sector');

  const common = {
    roles: owner ? ROLES[owner] : failing ? undefined : [...ROLES.players, ...ROLES.bots],
    area: sector ? areaOf(sector) : undefined,
    minFailures: failing ? 1 : undefined,
  };
  const missionType = kind && isOneOf(WorldMissionTypeSchema.options, kind) ? kind : undefined;
  const trips: FlightFilter = {
    ...common,
    purposes: kind && tripPurposes.filter((purpose) => flightKindOf(purpose) === kind),
    departedBy: failing ? undefined : now,
  };
  const missions = { ...common, missionType };
  const withTrips = !missionType;
  const withMissions = !kind || missionType !== undefined;
  const size = WORLD_CONFIG.SECTOR;
  const upTo = page.offset + page.limit;
  const [tripCount, missionCount, tripRows, missionRows] = await Promise.all([
    withTrips ? countFlights(db, trips) : 0,
    withMissions ? countWorldFlights(db, missions, size) : 0,
    withTrips ? listFlights(db, trips, upTo) : [],
    withMissions ? listWorldFlights(db, missions, size, upTo) : [],
  ]);
  const flights = [...tripRows.map(fromTrip), ...missionRows.map(fromMission)]
    .sort((a, b) => a.arrivesAt.getTime() - b.arrivesAt.getTime() || (a.id < b.id ? -1 : 1))
    .slice(page.offset, upTo);
  return {
    total: tripCount + missionCount,
    sector: sector && { sectorX: sector.sectorX, sectorY: sector.sectorY },
    flights: flights.map((flight) => ({
      ...flight,
      departedAt: flight.departedAt.toISOString(),
      arrivesAt: flight.arrivesAt.toISOString(),
      retryAt: flight.retryAt?.toISOString() ?? null,
    })),
  };
}
