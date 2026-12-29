import { LogbookEntrySchema } from '@orions-frontier/shared';
import { expect, test } from 'vitest';
import { battles, finishedRows, stalledRows } from '../../src/features/overview/away-report';

let id = 0;
const entry = (type: string, data: object | null, stationId: string | null = 'a') =>
  LogbookEntrySchema.parse({
    id: String(++id),
    type,
    stationId,
    summary: `summary ${id}`,
    data,
    occurredAt: '2026-12-29T12:00:00.000Z',
    combatId: null,
  });

test('finished work is one row per kind and station, with the highest level and all ships', () => {
  const rows = finishedRows([
    entry('building_completed', { buildingKey: 'core', newLevel: 6 }),
    entry('building_completed', { buildingKey: 'warehouse', newLevel: 3 }),
    entry('building_completed', { buildingKey: 'core', newLevel: 5 }),
    entry('building_completed', { buildingKey: 'core', newLevel: 2 }, 'b'),
    entry('spacecraft_completed', { spacecraftKey: 'mole', amount: 2 }),
    entry('spacecraft_completed', { spacecraftKey: 'mole', amount: 1 }),
    entry('research_completed', { technologyKey: 'ion_propulsion', newLevel: 2 }),
    entry('combat_defended', null),
  ]);
  expect(rows.map(({ detail, stationId, section }) => [detail, stationId, section])).toEqual([
    ['Core 6, Warehouse 3', 'a', 'buildings'],
    ['Core 2', 'b', 'buildings'],
    ['3× Mole', 'a', 'fleet'],
    ['Ion Propulsion 2', null, null],
  ]);
});

test('entries without data still show their sentence', () => {
  const old = entry('building_completed', null);
  expect(finishedRows([old])[0]?.detail).toBe(old.summary);
});

test('stalled work leads to where it goes on, miners once per station', () => {
  const dropped = (kind: string) =>
    entry('queue_job_dropped', { kind, key: 'x', targetLevel: 2, refunded: {} });
  const rows = stalledRows([
    entry('storage_full', { spacecraftKey: 'mole', amount: 1 }),
    entry('storage_full', { spacecraftKey: 'mole', amount: 2 }),
    dropped('building'),
    dropped('defense'),
    dropped('research'),
  ]);
  expect(rows.map(({ stationId, section }) => [stationId, section])).toEqual([
    ['a', 'logistics'],
    ['a', 'buildings'],
    ['a', 'defense'],
    [null, null],
  ]);
});

test('attacks on the player come before their own', () => {
  const own = entry('combat_resolved', null);
  const defended = entry('combat_defended', null);
  expect(battles([own, defended])).toEqual([defended, own]);
});
