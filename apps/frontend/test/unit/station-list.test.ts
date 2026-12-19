import { expect, test } from 'vitest';
import { pickStations, type StationListRow } from '../../src/features/overview/station-list';

const rows: StationListRow[] = [
  { name: 'Prime', tones: ['info'], freeSlot: false },
  { name: 'Outpost', tones: ['warning', 'danger'], freeSlot: true },
  { name: 'Forge', tones: [], freeSlot: true },
  { name: 'Colony', tones: ['warning'], freeSlot: false },
];
const names = (list: StationListRow[]) => list.map((row) => row.name);

test('sorts attacks first, then warnings, then info, keeping order on ties', () => {
  expect(names(pickStations(rows, '', 'all'))).toEqual(['Outpost', 'Colony', 'Prime', 'Forge']);
});

test('filters by attention, free build slot and a case-insensitive name search', () => {
  expect(names(pickStations(rows, '', 'attention'))).toEqual(['Outpost', 'Colony', 'Prime']);
  expect(names(pickStations(rows, '', 'free-slot'))).toEqual(['Outpost', 'Forge']);
  expect(names(pickStations(rows, 'POST ', 'all'))).toEqual(['Outpost']);
});
