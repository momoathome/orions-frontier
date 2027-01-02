import { describe, expect, test } from 'vitest';
import {
  calculateBuildingBuildTime,
  calculateConstructionSpeedBonus,
  calculateDefenseUpgradeBuildTime,
  durationFactor,
  getDefenseUpgrade,
} from '@orions-frontier/game-config';
import type { QueuedJob } from '@orions-frontier/shared';
import { estimateStationQueueTimes } from '../../src/features/station/queue-times';

const MIN = 60_000;
const job = (id: string, kind: QueuedJob['kind'], key: string, targetLevel: number) => ({
  repair: false,
  id,
  kind,
  key,
  targetLevel,
  stationId: 's1',
  paidCost: [],
});
const speed = (core: number) => durationFactor(calculateConstructionSpeedBonus(core));
const building = (key: 'core' | 'warehouse', level: number, core: number) =>
  calculateBuildingBuildTime(key, level) * speed(core) * 1_000;

describe('station queue times', () => {
  test('jobs wait for a free slot and a finished Core speeds up what starts after it', () => {
    const times = estimateStationQueueTimes(
      {
        slots: 1,
        running: [{ key: 'core', endsAt: 10 * MIN }],
        queue: [job('j1', 'building', 'warehouse', 3)],
        buildings: { core: 4, warehouse: 2 },
        research: {},
        constructionBonus: 0,
      },
      0
    );
    expect(times.get('j1')?.endsAt).toBeCloseTo(10 * MIN + building('warehouse', 3, 5));
  });

  test('a later level waits for an earlier one even while another slot is free', () => {
    const times = estimateStationQueueTimes(
      {
        slots: 2,
        running: [],
        queue: [job('j1', 'building', 'warehouse', 3), job('j2', 'building', 'warehouse', 4)],
        buildings: { core: 1, warehouse: 2 },
        research: {},
        constructionBonus: 0,
      },
      0
    );
    const first = building('warehouse', 3, 1);
    expect(times.get('j1')?.endsAt).toBeCloseTo(first);
    expect(times.get('j2')?.endsAt).toBeCloseTo(first + building('warehouse', 4, 1));
  });

  test('a first defense level waits until its required building is built', () => {
    const minefield = getDefenseUpgrade('minefield');
    const needs = Object.entries(minefield.requirements.buildings ?? {})[0];
    if (!needs) return;
    const [key, level] = needs;
    const times = estimateStationQueueTimes(
      {
        slots: 2,
        running: [{ key, endsAt: 5 * MIN }],
        queue: [job('j1', 'defense', 'minefield', minefield.startingLevel + 1)],
        buildings: { core: 1, [key]: level - 1 },
        research: minefield.requirements.research ?? {},
        constructionBonus: 0,
      },
      0
    );
    const seconds = calculateDefenseUpgradeBuildTime('minefield', minefield.startingLevel + 1);
    // The finished requirement may be the Core itself, which speeds the defense up.
    const core = key === 'core' ? level : 1;
    expect(times.get('j1')?.endsAt).toBeCloseTo(5 * MIN + seconds * speed(core) * 1_000);
  });

  test('a repair takes half the time and waits for no requirement', () => {
    const times = estimateStationQueueTimes(
      {
        slots: 2,
        running: [],
        queue: [
          { ...job('j1', 'building', 'warehouse', 3), repair: true },
          { ...job('j2', 'defense', 'defense_drones', 1), repair: true },
        ],
        buildings: { core: 1, warehouse: 2 },
        research: {},
        constructionBonus: 0,
      },
      0
    );
    expect(times.get('j1')?.endsAt).toBeCloseTo(building('warehouse', 3, 1) / 2);
    expect(times.has('j2')).toBe(true);
  });
});
