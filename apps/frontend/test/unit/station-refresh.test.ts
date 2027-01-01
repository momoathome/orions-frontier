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

test('new ships show up although an asteroid fails to load; mining keeps its last state', async () => {
  const assignments = [{ asteroidId: 'rock' }];
  let ships = ['mole'];
  let asteroidStatus = 404;
  vi.stubGlobal('fetch', (url: URL) => {
    const path = url.pathname;
    if (path.includes('/asteroids/'))
      return Promise.resolve(new Response('{}', { status: asteroidStatus }));
    const body = path.endsWith('/mining-assignments')
      ? { assignments }
      : path.endsWith('/spacecrafts')
        ? { spacecrafts: ships }
        : path.endsWith('/buildings')
          ? { buildings: [], buildSlots: null }
          : { resources: {} };
    return Promise.resolve(new Response(JSON.stringify(body)));
  });
  const store = useStationStore();
  await store.refreshStation('home');
  const income = store.state.details['home']?.income;
  expect(income).toBeTruthy();
  expect(live.online).toBe(true);

  ships = ['mole', 'titan'];
  asteroidStatus = 500;
  await store.refreshStation('home');
  expect(store.state.details['home']).toMatchObject({
    fleet: { spacecrafts: ['mole', 'titan'] },
    income,
    assignments,
  });
  expect(live.online).toBe(false);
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
