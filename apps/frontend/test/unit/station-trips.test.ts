import type { UserTrip, WorldTripPurpose } from '@orions-frontier/shared';
import { expect, test } from 'vitest';
import { summarizeStationTrips } from '../../src/features/overview/trips';

const NOW = Date.parse('2026-12-09T12:00:00Z');
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();
let id = 0;
const trip = (
  purpose: WorldTripPurpose,
  departed: number,
  arrives: number,
  from = 'home',
  to = 'rock'
): UserTrip => ({
  id: String(++id),
  groupSize: 5,
  fromType: from === 'rock' ? 'asteroid' : 'station',
  fromId: from,
  toType: to === 'rock' ? 'asteroid' : 'station',
  toId: to,
  departedAt: at(departed),
  arrivesAt: at(arrives),
  purpose,
  cargoManifest: null,
  spacecraft: null,
});

test('counts mining phases and missions of one station, soonest first', () => {
  const trips = [
    trip('mine', -5, 10),
    trip('mining_return', 5, 30, 'rock', 'home'), // still mining at the asteroid
    trip('mining_return', -10, 8, 'rock', 'home'), // flying home
    trip('mining_return', -10, 3, 'rock', 'home'),
    trip('transport', -1, 40, 'home', 'colony'),
    trip('transport', -2, 25, 'home', 'colony'),
    trip('expedition', -1, 15),
    trip('mine', -5, 10, 'colony'), // another station's
    trip('mine', -50, -1), // already landed
  ];
  expect(summarizeStationTrips(trips, 'home', ['home', 'colony'], NOW)).toEqual({
    mining: { outbound: 5, mining: 5, returning: 10, nextDelivery: NOW + 3 * 60_000 },
    missions: [
      {
        purpose: 'expedition',
        title: 'Expedition',
        count: 1,
        startedAt: NOW - 60_000,
        nextAt: NOW + 15 * 60_000,
      },
      {
        purpose: 'transport',
        title: 'Cargo en route',
        count: 2,
        startedAt: NOW - 120_000,
        nextAt: NOW + 25 * 60_000,
      },
    ],
  });
});

test('a trip between two own stations counts for the one it left', () => {
  const trips = [trip('transport_return', -1, 20, 'colony', 'home')];
  expect(summarizeStationTrips(trips, 'colony', ['home', 'colony'], NOW).missions).toHaveLength(1);
});
