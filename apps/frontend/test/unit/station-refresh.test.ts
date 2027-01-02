import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { required } from '@orions-frontier/shared';
import { wsClient } from '../../src/shared/api/ws-client';
import { live } from '../../src/shared/lib/live';
import { useStationStore } from '../../src/features/station/store';

// Runs without a browser: only what the store and the socket touch.
vi.hoisted(() => {
  vi.stubGlobal('location', new URL('http://localhost'));
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', { hidden: false, createElement: () => ({}) });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
});

class FakeSocket {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 1;
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onclose?: ((event: { code: number }) => void) | null;
  send = vi.fn();
  close = vi.fn();
  constructor() {
    FakeSocket.all.push(this);
  }
  authenticate() {
    this.onopen?.();
    this.onmessage?.({ data: '{"type":"authenticated"}' });
  }
}
const socket = () => required(FakeSocket.all.at(-1), 'socket');

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
});

afterEach(() => {
  wsClient.disconnect();
  vi.useRealTimers();
});

test('a failed asteroid does not hold back new ships, and the station is tried again', async () => {
  const assignments = [{ asteroidId: 'rock' }];
  let ships = ['mole'];
  let asteroidStatus = 404;
  let stationLoads = 0;
  vi.stubGlobal('fetch', (url: URL) => {
    const path = url.pathname;
    if (path.includes('/asteroids/'))
      return Promise.resolve(new Response('{}', { status: asteroidStatus }));
    if (path.endsWith('/spacecrafts')) stationLoads += 1;
    const body = path.endsWith('/stations')
      ? [{ id: 'home' }]
      : path.endsWith('/mining-assignments')
        ? { assignments }
        : path.endsWith('/spacecrafts')
          ? { spacecrafts: ships }
          : path.endsWith('/buildings')
            ? { buildings: [], buildSlots: null }
            : { resources: {} };
    return Promise.resolve(new Response(JSON.stringify(body)));
  });
  const store = useStationStore();
  const stop = store.start();
  expect(await store.stationsLoaded()).toBe(true);
  await store.refreshStation('home');
  const income = store.state.details['home']?.income;
  expect(income).toBeTruthy();

  ships = ['mole', 'titan'];
  asteroidStatus = 500;
  await store.refreshStation('home');
  expect(store.state.details['home']).toMatchObject({
    fleet: { spacecrafts: ['mole', 'titan'] },
    income,
    assignments,
  });

  // 10 s, then 20 s; a success ends the attempts.
  await vi.advanceTimersByTimeAsync(10_000);
  expect(stationLoads).toBe(3);
  await vi.advanceTimersByTimeAsync(19_000);
  expect(stationLoads).toBe(3);
  asteroidStatus = 404;
  await vi.advanceTimersByTimeAsync(1_000);
  expect(stationLoads).toBe(4);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(stationLoads).toBe(4);

  // Leaving the game ends them too.
  asteroidStatus = 500;
  await store.refreshStation('home');
  stop();
  await vi.advanceTimersByTimeAsync(600_000);
  expect(stationLoads).toBe(5);
});

test('docked salvagers count as idle only while a wreck or debris is in scanner range', async () => {
  let hits: unknown[] = [];
  let docked = 2;
  let searches = 0;
  vi.stubGlobal('fetch', (url: URL) => {
    const path = url.pathname;
    if (path.endsWith('/resource-search')) searches += 1;
    const collector = {
      definition: { key: 'collector', role: 'salvager', miningRate: 500 },
      amount: 3,
      lockedAmount: 3 - docked,
    };
    const body = path.endsWith('/stations')
      ? [{ id: 'home', x: 0, y: 0 }]
      : path.endsWith('/resource-search')
        ? { hits, truncated: false }
        : path.endsWith('/mining-assignments')
          ? { assignments: [] }
          : path.endsWith('/spacecrafts')
            ? { spacecrafts: [collector] }
            : path.endsWith('/buildings')
              ? { buildings: [], buildSlots: null }
              : { resources: {} };
    return Promise.resolve(new Response(JSON.stringify(body)));
  });
  const store = useStationStore();
  const stop = store.start();
  await store.stationsLoaded();
  await store.refreshStation('home');
  const idle = () => store.stationFleet('home');

  await store.refreshSalvage();
  expect(idle()).toMatchObject({ idleSalvagers: 0, idleMiners: 0 });
  hits = [{ id: 'debris' }];
  await store.refreshSalvage();
  expect(idle()).toMatchObject({ idleSalvagers: 2, idleMiners: 0 });

  // All out: nothing to report and nothing to ask the server.
  docked = 0;
  await store.refreshStation('home');
  await store.refreshSalvage();
  expect(idle().idleSalvagers).toBe(0);
  expect(searches).toBe(2);
  stop();
});

test('a station list that fails to load is not taken for an empty one', async () => {
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('{}', { status: 500 })));
  const store = useStationStore();
  const stop = store.start();
  expect(await store.stationsLoaded()).toBe(false);
  stop();
});

test('only a connection missing for 5 s is shown, until it is back', () => {
  wsClient.connect('token');
  socket().authenticate();
  socket().onclose?.({ code: 1006 });
  vi.advanceTimersByTime(1_000);
  socket().authenticate();
  vi.advanceTimersByTime(20_000);
  expect(live.reconnecting).toBe(false);

  // Every attempt fails at once; the time counts from the first drop.
  socket().onclose?.({ code: 1006 });
  vi.advanceTimersByTime(1_000);
  socket().onclose?.({ code: 1006 });
  vi.advanceTimersByTime(3_999);
  expect(live.reconnecting).toBe(false);
  vi.advanceTimersByTime(1);
  expect(live.reconnecting).toBe(true);
  socket().authenticate();
  expect(live.reconnecting).toBe(false);
});

test('a first connection that came late or a dropped one reloads once, a prompt one does not', () => {
  const reload = vi.fn();
  wsClient.onReconnected(reload);
  wsClient.connect('token');
  socket().authenticate();
  expect(reload).not.toHaveBeenCalled();

  wsClient.connect('token');
  socket().onclose?.({ code: 1006 });
  vi.advanceTimersByTime(1_000);
  socket().authenticate();
  expect(reload).toHaveBeenCalledTimes(1);

  socket().onclose?.({ code: 1006 });
  vi.advanceTimersByTime(1_000);
  socket().authenticate();
  expect(reload).toHaveBeenCalledTimes(2);
});
