import { expect, test } from 'vitest';
import {
  attentionItems,
  upcoming,
  type StationStatus,
  type UpcomingEvent,
} from '../../src/features/overview/attention';

const NOW = Date.parse('2026-12-09T12:00:00Z');
const station = (id: string, patch: Partial<StationStatus> = {}): StationStatus => ({
  id,
  name: id,
  attackAt: null,
  attacks: 0,
  idleMiners: 0,
  storage: { fill: 0.2, resourceKey: 'carbon' },
  freeBuildSlots: 0,
  ...patch,
});
const noResearch = { free: 0, running: 1, slots: 1 };

test('a quiet empire needs nothing', () => {
  expect(attentionItems([station('a'), station('b')], noResearch, NOW)).toEqual([]);
});

test('groups each kind across stations, worst station first, attacks on top', () => {
  const items = attentionItems(
    [
      station('a', { idleMiners: 2, freeBuildSlots: 1 }),
      station('b', { idleMiners: 3, attackAt: NOW + 6 * 60_000, attacks: 3 }),
      station('c', { storage: { fill: 0.96, resourceKey: 'titanium' }, freeBuildSlots: 2 }),
    ],
    { free: 1, running: 1, slots: 2 },
    NOW
  );
  expect(items.map((item) => item.key)).toEqual(['attack', 'idle', 'storage', 'build', 'research']);
  expect(items[0]).toMatchObject({
    title: '3 incoming attacks',
    stationId: 'b',
    badge: '6:00',
    section: 'defense',
  });
  expect(items[1]).toMatchObject({
    title: '5 miners idle',
    detail: 'b and 1 more',
    stationId: 'b',
  });
  expect(items[2]).toMatchObject({ title: 'Storage almost full', badge: '96%', stationId: 'c' });
  expect(items[3]).toMatchObject({ title: '3 build slots free', stationId: 'c' });
  expect(items[4]).toMatchObject({ stationId: null, detail: '1 of 2 running' });
});

test('coming up keeps the window, sorts and counts what it cuts', () => {
  const event = (key: string, minutes: number): UpcomingEvent => ({
    key,
    at: NOW + minutes * 60_000,
    title: key,
    stationId: null,
    tone: 'build',
  });
  const events = [
    event('late', 300),
    event('past', -5),
    event('b', 30),
    event('a', 10),
    event('c', 50),
  ];
  expect(upcoming(events, NOW, 1, 2)).toEqual({ shown: [events[3], events[2]], more: 1 });
  expect(upcoming(events, NOW, 12, 10).shown.map((e) => e.key)).toEqual(['a', 'b', 'c', 'late']);
});
