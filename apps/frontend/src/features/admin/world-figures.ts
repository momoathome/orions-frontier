import { flightKinds, type AdminWorld } from '@orions-frontier/shared';

/** Flights under way of every kind, out and back, of players and bots. */
export const countFlights = ({ flights }: Pick<AdminWorld, 'flights'>): number =>
  flightKinds
    .flatMap((kind) => [flights[kind].out.flights, flights[kind].back.flights])
    .reduce((sum, { players, bots }) => sum + players + bots, 0);

/** Asteroids somebody has miners assigned to. */
export const countMined = ({ total }: Pick<AdminWorld['asteroids'], 'total'>): number =>
  total.total - total.neither;
