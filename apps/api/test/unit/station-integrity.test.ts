import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  coarseIntegrity,
  colonyCargoProblem,
  defaultColonyCargo,
  isCoreProtected,
  MIN_COLONY_CARGO,
  stationIntegrity,
} from '@orions-frontier/game-config';
import { buildingKeys } from '@orions-frontier/shared';

test('integrity is the share of building levels above 1 that still stand', () => {
  const rows = (...levels: [key: string, level: number, peakLevel: number][]) =>
    levels.map(([buildingKey, level, peakLevel]) => ({ buildingKey, level, peakLevel }));
  const all = (level: number, peak: number) =>
    rows(...buildingKeys.map((key): [string, number, number] => [key, level, peak]));
  assert.equal(stationIntegrity(all(1, 1)), 100, 'never above level 1');
  assert.equal(stationIntegrity(all(10, 10)), 100);
  assert.equal(stationIntegrity(all(1, 10)), 0);
  // 9 + 4 of 9 + 9 levels above 1, whatever the building is worth.
  assert.equal(stationIntegrity(rows(['core', 10, 10], ['dock', 5, 10])), 72);
  // Neither the defense nor a stored peak below the level counts.
  assert.equal(stationIntegrity(rows(['core', 10, 0], ['minefield', 0, 20])), 100);
  // Rounded down: just below half never shows as 50.
  const half = (standing: number) => rows(['core', standing + 1, 101]);
  assert.deepEqual([half(50), half(49)].map(stationIntegrity), [50, 49]);
  assert.deepEqual([half(50), half(49)].map(isCoreProtected), [true, false]);
  // Never above level 1: no protection despite 100 %, and a defense level does not change that.
  const fresh = [...all(1, 1), ...rows(['minefield', 5, 5])];
  assert.deepEqual([isCoreProtected(fresh), isCoreProtected(all(1, 2))], [false, false]);
  assert.equal(isCoreProtected(rows(['core', 1, 1], ['dock', 2, 2])), true);
  assert.equal(stationIntegrity(rows(['core', 10, 20], ['dock', 20, 20], ['hangar', 1, 20])), 49);
});

test('outsiders see integrity in four coarse tiers', () => {
  assert.deepEqual([0, 1, 25, 26, 51, 76, 100].map(coarseIntegrity), [0, 25, 25, 50, 75, 100, 100]);
});

test('colony cargo needs the starting resources, fits the settler and the stock', () => {
  assert.equal(colonyCargoProblem(defaultColonyCargo()), null);
  assert.match(colonyCargoProblem({ ...MIN_COLONY_CARGO, carbon: 1 }) ?? '', /at least/);
  assert.match(colonyCargoProblem({ ...MIN_COLONY_CARGO, kyber_crystal: 5_000 }) ?? '', /at most/);
  assert.match(colonyCargoProblem({ ...MIN_COLONY_CARGO, carbon: 2.5 }) ?? '', /./);
  assert.equal(
    colonyCargoProblem(MIN_COLONY_CARGO, { ...MIN_COLONY_CARGO, carbon: 249 }),
    'Insufficient carbon'
  );
});
