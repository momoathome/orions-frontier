import { afterEach, expect, test, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import {
  ErrorCode,
  FlightKindSchema,
  type AdminServer,
  type AuthenticatedUser,
} from '@orions-frontier/shared';
import { useAuthStore } from '../../src/features/auth/store';
import {
  checkAction,
  checkAllianceAction,
  checkAnnouncement,
  checkStationAction,
  grantOf,
  mayBeStale,
} from '../../src/features/admin/action-form';
import { describeReward, describeTarget } from '../../src/shared/lib/contract-text';
import { formatShare, toLocalInput } from '../../src/features/admin/format';
import { useLoader } from '../../src/features/admin/loader';
import { serverWarnings } from '../../src/features/admin/server-state';
import { useAction } from '../../src/features/admin/use-action';
import {
  parseFeedbackQuery,
  parseHistoryQuery,
  parsePlayerQuery,
  toPlayerQuery,
} from '../../src/features/admin/players-query';
import { countFlights, countMined } from '../../src/features/admin/world-figures';
import {
  parseBotQuery,
  parseFlightQuery,
  toFlightQuery,
} from '../../src/features/admin/world-query';
import { ApiError } from '../../src/shared/api/api-client';
import { positionFromQuery } from '../../src/features/map/position-query';
import { router } from '../../src/router/index';

// Runs without a browser: only what the router and the stores touch while they load.
vi.hoisted(() => {
  vi.stubGlobal('location', new URL('http://localhost'));
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', { querySelector: () => null, createElement: () => ({}) });
  vi.stubGlobal('history', {
    state: null,
    pushState: () => undefined,
    replaceState: () => undefined,
  });
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  });
});

const auth = useAuthStore();

/** Logs in through the store, with an API that answers with this role. */
async function logIn(role: AuthenticatedUser['role']) {
  const user = { id: '1', username: 'someone', email: 'a@b.test', role };
  vi.stubGlobal('fetch', async () => Response.json({ token: 'token', user }));
  await auth.login({ email: 'a@b.test', password: 'irrelevant' });
}

afterEach(async () => {
  auth.logout();
  await router.push('/imprint');
});

test('a rate shows its counts below 50 players', () => {
  expect(formatShare(0, 0)).toBe('–');
  expect(formatShare(3, 8)).toBe('38% (3 of 8)');
  expect(formatShare(20, 49)).toBe('41% (20 of 49)');
  expect(formatShare(20, 50)).toBe('40%');
});

test('guests and players find nothing at an admin address, which stays as it is', async () => {
  const address = '/admin/players?sort=name';
  await router.push(address);
  expect(router.currentRoute.value).toMatchObject({ name: 'NotFound', fullPath: address });

  await logIn('player');
  await router.push('/imprint');
  await router.push(address);
  expect(router.currentRoute.value).toMatchObject({ name: 'NotFound', fullPath: address });
  expect(router.currentRoute.value.meta.title).toBe('Page not found');
});

test('an admin gets the panel', async () => {
  await logIn('admin');
  await router.push('/admin/players');
  expect(router.currentRoute.value).toMatchObject({
    fullPath: '/admin/players',
    meta: { requiresAuth: true, adminOnly: true },
  });
  await router.push('/admin/nothing-here');
  expect(router.currentRoute.value.name).toBe('NotFound');
});

test('the address keeps filters and sorting, and what does not fit is left out', () => {
  const list = {
    sort: 'influence',
    descending: false,
    filters: { signedUpWithin: 30, mission: 'assign_miner' },
    page: 3,
  } as const;
  const { query } = router.resolve({ path: '/admin/players', query: toPlayerQuery(list) });
  expect(parsePlayerQuery(query)).toEqual(list);
  expect(parsePlayerQuery({ sort: 'email', signup: '5', page: '-1' })).toEqual({
    sort: 'lastVisitAt',
    descending: true,
    filters: {},
    page: 1,
  });
});

test('the address keeps the row of Balancing a list came from', () => {
  const list = {
    sort: 'name',
    descending: true,
    filters: { activeWithin: 7, trait: { key: 'storage_full_carbon', days: 30 } },
    page: 1,
  } as const;
  const { query } = router.resolve({ path: '/admin/players', query: toPlayerQuery(list) });
  expect(query).toMatchObject({ trait: 'storage_full_carbon' });
  expect(parsePlayerQuery(query)).toEqual(list);
  // One that is unknown, or without a period, goes alone and leaves the other filters.
  const { within, ...noPeriod } = query;
  expect(within).toBe('30');
  for (const wrong of [{ ...query, trait: 'rich' }, { ...query, within: '8' }, noPeriod]) {
    expect(parsePlayerQuery(wrong).filters).toEqual({ activeWithin: 7 });
  }
});

test('the address keeps the state and page of the feedback', () => {
  expect(parseFeedbackQuery({ state: 'done', page: '2' })).toEqual({ state: 'done', page: 2 });
  expect(parseFeedbackQuery({ state: 'lost', page: 'x' })).toEqual({ state: 'open', page: 1 });
});

test('the address keeps the type and page of a history', () => {
  expect(parseHistoryQuery({ type: 'combat_resolved', page: '2' })).toEqual({
    type: 'combat_resolved',
    page: 2,
  });
  expect(parseHistoryQuery({ type: 'nonsense', page: '0' })).toEqual({ type: undefined, page: 1 });
});

test('a late answer never replaces a newer one', async () => {
  const answers = new Map<string, (text: string) => void>();
  const key = ref('old');
  const { state } = useLoader(
    () => key.value,
    (name) => new Promise<string>((resolve) => answers.set(name, resolve))
  );
  key.value = 'new';
  await nextTick();
  answers.get('new')?.('new answer');
  await vi.waitFor(() => {
    expect(state.loading).toBe(false);
  });
  answers.get('old')?.('old answer');
  await nextTick();
  expect(state).toEqual({ data: 'new answer', loading: false, error: null });
});

test('the map opens at the position in its address', () => {
  const { href } = router.resolve({ path: '/map', query: { x: -1200.5, y: 0 } });
  expect(positionFromQuery(href.slice(href.indexOf('?')))).toEqual({ x: -1200.5, y: 0 });
  expect(positionFromQuery('')).toBeNull();
  expect(positionFromQuery('?x=1&y=far')).toBeNull();
  expect(positionFromQuery('?x=&y=')).toBeNull();
});

test('the filters of the flight list survive the address, what does not fit is dropped', () => {
  const filters = {
    kind: 'attack',
    owner: 'bots',
    sectorId: '38a95411-7f4f-44b8-b333-50aa94736346',
    failing: true,
  } as const;
  const { query } = router.resolve({ path: '/x', query: toFlightQuery(filters, 3) });
  expect(parseFlightQuery(query)).toEqual({ filters, page: 3 });

  const none = { kind: undefined, owner: undefined, sectorId: undefined, failing: undefined };
  expect(router.resolve({ path: '/x', query: toFlightQuery(none) }).fullPath).toBe('/x');
  expect(
    parseFlightQuery({ kind: 'walk', owner: 'admin', sector: '7', failing: 'no', page: '-1' })
  ).toEqual({ filters: none, page: 1 });
  expect(parseBotQuery({ profile: 'warlord', goal: 'none' }).filters).toEqual({
    profile: 'warlord',
    goal: 'none',
  });
});

test('input the server would refuse is named at its field before sending', () => {
  const check = (name: string) => checkAction('rename', { name }, 'Nova').name;
  expect(check('Vega')).toBeUndefined();
  expect(check(' ab ')).toBe('The name needs at least 3 characters');
  expect(check('orion-bot-1')).toBe('This name is reserved');
  expect(check(' Nova ')).toBe('The account already has this name');
  expect(check('nova')).toBeUndefined();
  // Only a rename has a name.
  expect(checkAction('lock', { name: '' }, 'Nova')).toEqual({});
});

test('a station name follows the rules of the founding, a move has none', () => {
  const check = (name: string) => checkStationAction('rename_station', { name }, 'Nova').name;
  expect(check('V')).toBeUndefined();
  expect(check('  ')).toBe('The name needs at least 1 character');
  expect(check('x'.repeat(129))).toBe('The name can have at most 128 characters');
  expect(check(' Nova ')).toBe('The station already has this name');
  expect(checkStationAction('move_station', { name: '' }, 'Nova')).toEqual({});
});

test('name and tag of an alliance follow the rules of the founding', () => {
  const current = { name: 'Old Guard', tag: 'OLD', description: 'Traders' };
  const check = (name: string, tag: string) =>
    checkAllianceAction('rename_alliance', { name, tag, body: '' }, current);
  expect(check(' New  Guard ', 'OLD')).toEqual({});
  expect(check(' Old  Guard ', ' OLD ').name).toBe('The alliance already has this name and tag');
  expect(check('ab', 'O')).toEqual({
    name: 'The name needs 3–32 characters',
    tag: 'The tag needs 2–5 letters, digits or . _ -',
  });
  const form = { name: 'Nova', tag: '', body: ' Traders ' };
  expect(checkAllianceAction('add_member', form, current)).toEqual({});
  expect(checkAllianceAction('set_description', form, current).body).toBe(
    'The alliance already has this description'
  );
});

test('an action reports its end also when its window was closed while it was sent', async () => {
  const send = vi.fn<() => Promise<void>>();
  const changed = vi.fn<() => void>();
  const stale = vi.fn<() => void>();
  const action = useAction<'move'>({
    initial: () => ({ name: 'Nova' }),
    check: () => ({}),
    send,
    button: () => 'Move',
    done: () => 'Moved',
    changed,
    stale,
  });
  // A failure stays in the open window; closing it loads the page again.
  send.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  action.start('move');
  await action.submit();
  expect(action.state).toMatchObject({ error: 'The server did not answer', failures: 1 });
  expect([stale.mock.calls.length, changed.mock.calls.length]).toEqual([1, 0]);
  action.close();
  expect(changed).toHaveBeenCalledTimes(1);

  send.mockResolvedValueOnce(undefined);
  action.start('move');
  const sent = action.submit();
  action.close();
  await sent;
  expect(action.state.outcome).toEqual({ text: 'Moved', failed: false });
  expect(changed).toHaveBeenCalledTimes(2);
});

test('the page is loaded again after a failure, unless nothing can have changed', () => {
  const failure = (status: number, code: ErrorCode) =>
    new ApiError(status, { error: { code, message: 'x' } }, 'x');
  expect(mayBeStale(failure(400, ErrorCode.VALIDATION_ERROR))).toBe(false);
  expect(mayBeStale(failure(400, ErrorCode.INVALID_INPUT))).toBe(true);
  expect(mayBeStale(failure(500, ErrorCode.INTERNAL_ERROR))).toBe(true);
  expect(mayBeStale(new TypeError('Failed to fetch'))).toBe(true);
});

test('a refresh that fails keeps the page, a reload shows the error', async () => {
  const load = vi.fn<() => Promise<string>>().mockResolvedValueOnce('first');
  const { state, reload, refresh } = useLoader(() => 'key', load);
  await vi.waitFor(() => {
    expect(state.data).toBe('first');
  });
  load.mockRejectedValue(new TypeError('Failed to fetch'));
  await refresh();
  expect(state).toEqual({ data: 'first', loading: false, error: null });
  await reload();
  expect(state.error).not.toBeNull();
  load.mockResolvedValue('second');
  await refresh();
  expect(state).toEqual({ data: 'second', loading: false, error: null });
});

test('the world counts flights of every kind and leg, and asteroids somebody mines', () => {
  const none = { flights: { players: 0, bots: 0 }, ships: { players: 0, bots: 0 } };
  const idle = { out: none, back: none };
  const flights = {
    mining: {
      out: { flights: { players: 1, bots: 20 }, ships: { players: 900, bots: 900 } },
      back: { flights: { players: 300, bots: 4_000 }, ships: { players: 900, bots: 900 } },
    },
    transport: idle,
    attack: { out: { ...none, flights: { players: 50_000, bots: 0 } }, back: none },
    support: idle,
    expedition: idle,
    colonization: idle,
    relocation: idle,
  };
  expect(Object.keys(flights)).toEqual(FlightKindSchema.options);
  expect(countFlights({ flights })).toBe(54_321);

  const total = { total: 10, playersOnly: 2, botsOnly: 3, both: 1, neither: 4 };
  expect(countMined({ total: { ...total, unitsLeft: 5, unitsAtStart: 9 } })).toBe(6);
});

test('a mining contract shows the current pace, an upgrade its station', () => {
  expect(
    describeTarget(
      {
        kind: 'mining',
        resourceKey: 'carbon',
        amount: 90_000,
        atCurrentPace: 60_000,
        share: 0.33,
        targetShare: 0.5,
      },
      null
    )
  ).toEqual({ kind: 'Mining', text: 'Mine 90,000 Carbon', note: 'At the current pace: 60,000' });
  expect(
    describeTarget(
      {
        kind: 'building',
        stationId: 'id',
        toLevel: 6,
        upgrades: [{ key: 'scanner', fromLevel: 1 }],
      },
      'Home'
    )
  ).toEqual({ kind: 'Building', text: 'Scanner from 1 to 6', note: 'Home' });
});

test('one defense reads like a building, several name their common level', () => {
  const target = { kind: 'defense', stationId: 'id', toLevel: 5 } as const;
  const minefield = { key: 'minefield', fromLevel: 0 } as const;
  expect(describeTarget({ ...target, upgrades: [minefield] }, 'Home').text).toBe(
    'Minefield from 0 to 5'
  );
  expect(
    describeTarget(
      { ...target, upgrades: [minefield, { key: 'armor_plating', fromLevel: 3 }] },
      'Home'
    )
  ).toEqual({
    kind: 'Defense',
    text: '2 defenses to level 5',
    note: 'Home: Minefield from 0, Armor Plating from 3',
  });
});

test('a reward names its ships first and what a grant is for', () => {
  expect(
    describeReward({
      kind: 'ships',
      resources: { titanium: 4_600 },
      spacecraft: { key: 'hauler', amount: 1 },
      goal: null,
    })
  ).toEqual({ text: '1 × Hauler, 4,600 Titanium', note: '' });
  expect(
    describeReward({
      kind: 'grant',
      resources: { kyber_crystal: 100, carbon: 500 },
      spacecraft: null,
      goal: { kind: 'building', key: 'scanner', level: 7, covered: 0.4 },
    }).note
  ).toBe('40% of what Scanner 7 still needs');
});

test('a grant holds only what was entered, and nothing is no grant', () => {
  expect(grantOf({})).toBeNull();
  expect(grantOf({ carbon: '', mole: 0 })).toBeNull();
  expect(grantOf({ carbon: 500, titanium: '', mole: 2 })).toEqual({
    resources: { carbon: 500 },
    ships: [{ spacecraftKey: 'mole', amount: 2 }],
  });
});

test('an announcement needs a headline, and a new one a time to come', () => {
  const now = new Date(2027, 0, 1, 20, 0);
  const past = { name: 'Update', until: toLocalInput(new Date(now.getTime() - 60_000)) };
  expect(past.until).toBe('2027-01-01T19:59');
  expect(checkAnnouncement(past, true, now.getTime()).until).toBeDefined();
  expect(checkAnnouncement(past, false, now.getTime())).toEqual({});
  expect(checkAnnouncement({ ...past, name: ' ' }, false, now.getTime()).name).toBeDefined();
});

test('the overview warns about a late simulation, a missing backup and errors of the server', () => {
  const now = Date.parse('2026-05-02T12:00:00.000Z');
  const good: AdminServer = {
    release: 'abc',
    startedAt: '2026-05-01T00:00:00.000Z',
    backup: { finishedAt: '2026-05-02T03:30:00.000Z', sizeBytes: 1 },
    simulation: { lastTick: null, waitingMs: 0, onTime: true },
    errors: { server: 0, browser: 7, kinds: 1, newest: [] },
  };
  expect(serverWarnings(good, now)).toEqual([]);
  expect(serverWarnings({ ...good, release: null, backup: null }, now)).toEqual([]);
  expect(serverWarnings(good, now + 24 * 3_600_000)).toHaveLength(1);
  expect(
    serverWarnings(
      {
        ...good,
        backup: null,
        simulation: { ...good.simulation, onTime: false },
        errors: { ...good.errors, server: 2 },
      },
      now
    )
  ).toHaveLength(3);
});
