import { describe, expect, test } from 'vitest';
import { calculateResearchDuration, researchDefinitions } from '@orions-frontier/game-config';
import type { ResearchKey, ResearchLevels, ResearchState } from '@orions-frontier/shared';
import { estimateQueueTimes } from '../../src/features/research/queue-times';

const LAB = 6;
const MIN = 60_000;

function state(
  levels: ResearchLevels,
  queue: [ResearchKey, number][],
  running: Partial<Record<ResearchKey, number>> = {}
): ResearchState {
  return {
    slots: 1,
    highestLaboratory: LAB,
    laboratories: [LAB],
    queue: queue.map(([key, targetLevel], index) => ({
      id: `job${index + 1}`,
      kind: 'research',
      key,
      targetLevel,
      stationId: 's1',
      paidCost: [],
    })),
    pausedJobIds: [],
    technologies: researchDefinitions.map((definition) => {
      const endsAt = running[definition.key];
      return {
        definition,
        level: levels[definition.key] ?? 0,
        startedAt: endsAt === undefined ? null : new Date(0).toISOString(),
        completesAt: endsAt === undefined ? null : new Date(endsAt).toISOString(),
        queuedLevel: levels[definition.key] ?? 0,
        next: null,
        blockers: [],
      };
    }),
  };
}

const duration = (key: ResearchKey, level: number) =>
  calculateResearchDuration(key, level, [LAB]) * 1_000;

describe('research queue times', () => {
  test('waiting jobs follow the running research one after another', () => {
    const times = estimateQueueTimes(
      state(
        { weapons: 2, armor: 1 },
        [
          ['weapons', 3],
          ['weapons', 4],
        ],
        { armor: 10 * MIN }
      ),
      0
    );
    const first = 10 * MIN + duration('weapons', 3);
    expect(times.get('job1')?.endsAt).toBe(first);
    expect(times.get('job2')?.endsAt).toBe(first + duration('weapons', 4));
  });

  test('a job of a running technology lets a later one use the free slot', () => {
    const times = estimateQueueTimes(
      state(
        { weapons: 1, armor: 1, research_network: 1 },
        [
          ['armor', 3],
          ['weapons', 2],
        ],
        { armor: 10 * MIN }
      ),
      0
    );
    expect(times.get('job2')?.endsAt).toBe(duration('weapons', 2));
    expect(times.get('job1')?.endsAt).toBe(10 * MIN + duration('armor', 3));
  });

  test('a slot unlocked by finished research is used from then on', () => {
    const times = estimateQueueTimes(
      state(
        { weapons: 1, armor: 1 },
        [
          ['armor', 2],
          ['weapons', 2],
        ],
        { research_network: 10 * MIN }
      ),
      0
    );
    expect(times.get('job1')?.endsAt).toBe(10 * MIN + duration('armor', 2));
    expect(times.get('job2')?.endsAt).toBe(10 * MIN + duration('weapons', 2));
  });

  test('a job whose prerequisite never arrives has no time', () => {
    const times = estimateQueueTimes(state({}, [['weapons', 3]]), 0);
    expect(times.size).toBe(0);
  });

  test('a paused job has no estimate', () => {
    const paused = { ...state({}, [['weapons', 1]]), pausedJobIds: ['job1'] };
    expect(estimateQueueTimes(paused, 0).has('job1')).toBe(false);
  });
});
