import { beforeEach, expect, test, vi } from 'vitest';
import { VisitRequestSchema } from '@orions-frontier/shared';
import { router } from '../../src/router/index';
import { sitePages } from '../../src/shared/lib/site-pages';
import { countVisit } from '../../src/shared/lib/visits';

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
  vi.stubGlobal('localStorage', { getItem: () => null });
});

const send = vi.fn<typeof fetch>();
beforeEach(() => {
  send.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', send);
});
/** What was sent, as far as the server would take it. */
const visits = () =>
  send.mock.calls.map(([, init]) =>
    typeof init?.body === 'string' ? VisitRequestSchema.parse(JSON.parse(init.body)) : null
  );

test('one visit per page load, for the first page only and without a token', async () => {
  countVisit(router.resolve('/de/anleitung'), false);
  await router.push('/imprint');
  await router.push('/register');
  expect(visits()).toEqual([{ page: 'guide', lang: 'de' }]);
  expect(send.mock.calls[0]?.[1]?.headers).toEqual({ 'Content-Type': 'application/json' });
});

test('every public page and the registration are visits the server knows', () => {
  for (const { path } of [...sitePages, { path: '/register' }]) {
    countVisit(router.resolve(path), false);
  }
  expect(visits()).toEqual([
    ...sitePages.map(({ key, lang }) => ({ page: key, lang })),
    { page: 'register', lang: 'en' },
  ]);
});

test('no visit with a stored login or on any other page', () => {
  countVisit(router.resolve('/'), true);
  for (const path of ['/login', '/map', '/admin', '/privacy', '/nowhere']) {
    countVisit(router.resolve(path), false);
  }
  expect(send).not.toHaveBeenCalled();
});

test('a failure stays silent', async () => {
  send.mockRejectedValue(new TypeError('Failed to fetch'));
  countVisit(router.resolve('/'), false);
  // An unhandled rejection would fail the run.
  await new Promise((resolve) => setTimeout(resolve));
  expect(send).toHaveBeenCalledOnce();
});
