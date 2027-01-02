import type { StationIncome, UserResourceSummary } from '@orions-frontier/shared';
import { expect, test } from 'vitest';
import { forecastStorage } from '../../src/features/mining/storage-forecast';

const summary: UserResourceSummary = {
  resources: { carbon: 0, hydrogenium: 400 },
  rates: {},
  storageCapacity: 1_000,
};
const income = (warpFuelPerHour: number): StationIncome => ({
  perHour: { carbon: 100, hydrogenium: 100 },
  warpFuelPerHour,
  unknownPerHour: 0,
  inTransit: {},
  arrivals: [],
  sources: [],
});
const row = (warpFuel: number, key: string) =>
  forecastStorage(summary, income(warpFuel), ['carbon', 'hydrogenium']).find((r) => r.key === key);

test('warp fuel lowers only the Hydrogenium rate and delays its full storage', () => {
  expect(row(40, 'hydrogenium')).toMatchObject({ mined: 100, rate: 60, hoursToFull: 10 });
  expect(row(40, 'carbon')).toMatchObject({ rate: 100, warpFuel: 0, hoursToFull: 10 });
});

test('storage never fills while warp burns more than the miners bring', () => {
  expect(row(150, 'hydrogenium')).toMatchObject({ rate: -50, hoursToFull: null });
});
