import { expect, test } from 'vitest';
import {
  attackedStations,
  stationsByTasks,
  upcoming,
  type StationStatus,
  type UpcomingEvent,
} from '../../src/features/overview/attention';

const NOW = Date.parse('2026-12-09T12:00:00Z');
const station = (id: string, patch: Partial<StationStatus> = {}): StationStatus => ({
  id,
  name: id,
  attacks: [],
  idleMiners: 0,
  idleSalvagers: 0,
  storage: { fill: 0.2, resourceKey: 'carbon' },
  freeBuildSlots: 0,
  ...patch,
});

test('lists what to do at each station, the busiest first, and keeps quiet ones', () => {
  const list = stationsByTasks([
    station('quiet'),
    station('full', { storage: { fill: 0.967, resourceKey: 'titanium' } }),
    station('busy', { idleMiners: 3, idleSalvagers: 1, freeBuildSlots: 2 }),
    station('over', { storage: { fill: 1.2, resourceKey: 'carbon' } }),
  ]);
  expect(list.map(({ station: s, tasks }) => [s.id, tasks.map((task) => task.title)])).toEqual([
    ['busy', ['3 miners idle', '1 salvager idle', '2 build slots free']],
    ['full', ['Titanium storage 96%']],
    ['over', ['Carbon storage full']],
    ['quiet', []],
  ]);
});

test('lists every attacked station, the soonest arrival first', () => {
  const later = station('later', { attacks: [NOW + 700] });
  const sooner = station('sooner', { attacks: [NOW + 300, NOW + 900] });
  expect(attackedStations([station('safe'), later, sooner])).toEqual([sooner, later]);
});

test('coming up sorts and drops what is over or has no time', () => {
  const event = (key: string, at: number): UpcomingEvent => ({
    key,
    at,
    title: key,
    stationId: null,
    tone: 'build',
  });
  const events = [
    event('late', NOW + 90_000_000),
    event('past', NOW - 5),
    event('unknown', NaN),
    event('soon', NOW + 10),
  ];
  expect(upcoming(events, NOW).map((e) => e.key)).toEqual(['soon', 'late']);
});
