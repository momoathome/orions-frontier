import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { AchievementState } from '@orions-frontier/shared';
import {
  almostThere,
  lineProgress,
  nextCelebration,
} from '../../src/features/achievements/progress';
import { useAchievementStore } from '../../src/features/achievements/store';
import { medalScale } from '../../src/features/achievements/supernova';

// Runs without a browser: only what the store touches.
const page = vi.hoisted(() => {
  const state: { visibilityState: string; modal: object | null } = {
    visibilityState: 'hidden',
    modal: {},
  };
  vi.stubGlobal('location', new URL('http://localhost'));
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', {
    get visibilityState() {
      return state.visibilityState;
    },
    querySelector: () => state.modal,
    // Vue asks for an element while it loads.
    createElement: () => ({}),
  });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
  return state;
});

type Unlocked = AchievementState['unlocked'];
const unlock = (key: Unlocked[number]['key'], tier: number, seen = false) => ({
  key,
  tier,
  seen,
  unlockedAt: '2026-12-25T10:00:00.000Z',
});

test('new unlocks play from the lowest to the highest, each line counts once', () => {
  expect(nextCelebration([unlock('fuel_line', 1, true)])).toBeNull();
  expect(
    nextCelebration([
      unlock('fuel_line', 1),
      unlock('fuel_line', 2),
      unlock('first_strike', 4),
      unlock('supply_lines', 5, true),
      unlock('payback', 1),
    ])
  ).toEqual({ unlock: { key: 'fuel_line', tier: 2 }, others: 2 });
});

test('progress runs to the next tier and an unlocked tier stays', () => {
  const lines = lineProgress({
    counters: { mined_hydrogenium: 2_000, shipped: 10, attacks_won: 0 },
    unlocked: [unlock('fuel_line', 1), unlock('first_strike', 5)],
  });
  const line = (key: string) => lines.find(({ definition }) => definition.key === key);
  expect(line('fuel_line')).toMatchObject({ tier: 1, target: 4_000, share: 0.5 });
  expect(line('first_strike')).toMatchObject({ tier: 5, complete: true, share: 1 });
  expect(almostThere(lines).map(({ definition }) => definition.key)[0]).toBe('fuel_line');
});

test('the medal starts as a dot, overshoots the screen and comes to rest', () => {
  expect(medalScale(1.4)).toBe(0);
  expect(medalScale(1.89)).toBeGreaterThan(1.3);
  expect(medalScale(2.5)).toBeCloseTo(0.46);
});

const store = useAchievementStore();
let unlocked: Unlocked = [];
let seenCalls: string[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  seenCalls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: URL | string, init?: RequestInit) => {
      if (!new URL(url, 'http://localhost').pathname.endsWith('/seen')) {
        return Promise.resolve(new Response(JSON.stringify({ counters: {}, unlocked })));
      }
      seenCalls.push(typeof init?.body === 'string' ? init.body : '');
      return Promise.resolve(new Response(null, { status: 204 }));
    })
  );
});
afterEach(() => {
  vi.useRealTimers();
});

test('a celebration waits until nothing is in the way and shows each unlock once', async () => {
  unlocked = [unlock('fuel_line', 1), unlock('fuel_line', 2)];
  let busy = true;
  const stop = store.start(() => !busy);

  await vi.advanceTimersByTimeAsync(3_000);
  expect(store.state.celebration).toBeNull();
  busy = false;
  await vi.advanceTimersByTimeAsync(3_000);
  expect(store.state.celebration).toBeNull();
  page.modal = null;
  await vi.advanceTimersByTimeAsync(3_000);
  expect(store.state.celebration).toBeNull();
  page.visibilityState = 'visible';
  await vi.advanceTimersByTimeAsync(3_000);
  expect(store.state.celebration).toEqual({
    unlock: { key: 'fuel_line', tier: 2 },
    others: 0,
    position: 1,
  });
  expect(seenCalls).toEqual([
    JSON.stringify({
      unlocks: [
        { key: 'fuel_line', tier: 1 },
        { key: 'fuel_line', tier: 2 },
      ],
    }),
  ]);

  store.advance();
  await vi.advanceTimersByTimeAsync(3_000);
  expect(store.state.celebration).toBeNull();
  stop();
});

test('a series goes on one by one, and skipping it marks the rest as shown', async () => {
  page.modal = null;
  page.visibilityState = 'visible';
  unlocked = [unlock('first_strike', 4), unlock('payback', 1), unlock('fuel_line', 2)];
  const stop = store.start(() => true);
  const shownKey = () => store.state.celebration?.unlock.key;

  await vi.advanceTimersByTimeAsync(3_000);
  expect(shownKey()).toBe('fuel_line');
  // The server still answers from before it knew: what was shown does not come back.
  await store.refresh();
  store.advance();
  expect(store.state.celebration).toEqual({
    unlock: { key: 'payback', tier: 1 },
    others: 1,
    position: 2,
  });
  // Nothing counts as shown before its turn.
  expect(seenCalls.join()).not.toContain('first_strike');

  store.skipAll();
  expect(seenCalls.at(-1)).toContain('first_strike');
  await vi.advanceTimersByTimeAsync(3_000);
  expect(store.state.celebration).toBeNull();
  stop();
});
