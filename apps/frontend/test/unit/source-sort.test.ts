import type { StationIncome } from '@orions-frontier/shared';
import { expect, test, vi } from 'vitest';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
const { sortSources, sourcePrefs } = await import('../../src/features/mining/source-sort');

const source = (
  asteroidId: string,
  perHour: number,
  depletionHours: number | null
): StationIncome['sources'][number] => ({
  asteroidId,
  asteroidName: asteroidId,
  primaryResourceKey: 'titanium',
  salvage: false,
  miners: 1,
  assignments: [],
  perHour,
  byResource: [
    { resourceKey: 'carbon', perHour: perHour * 0.25 },
    { resourceKey: 'titanium', perHour: perHour * 0.75 },
  ],
  warpFuelPerHour: 0,
  depletionHours,
});
const list = [
  source('unknown', 900, null),
  source('late', 800, 7),
  source('soon', 100, 4),
  source('soon-rich', 300, 4),
];
const ids = (order: 'depletion' | 'rate') => sortSources(list, order).map((s) => s.asteroidId);

test('sorts sources by depletion or by yield', () => {
  expect(sourcePrefs.order).toBe('depletion');
  expect(ids('depletion')).toEqual(['soon-rich', 'soon', 'late', 'unknown']);
  expect(ids('rate')).toEqual(['unknown', 'late', 'soon-rich', 'soon']);
});

test('lists the resource with the highest yield first', () => {
  expect(sortSources(list, 'rate')[0]?.byResource[0]?.resourceKey).toBe('titanium');
});
