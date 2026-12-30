import { afterEach, expect, test, vi } from 'vitest';
import { BACKGROUND_HEADER } from '@orions-frontier/shared';
import { apiClient } from '../../src/shared/api/api-client';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('only a tab in the background marks its requests, so they do not count as a visit', async () => {
  const send = vi.fn((_url: URL, _init: RequestInit) => Promise.resolve(new Response('{}')));
  vi.stubGlobal('fetch', send);
  for (const hidden of [false, true]) {
    vi.stubGlobal('document', { hidden });
    await apiClient.get('/stations');
  }
  const marks = send.mock.calls.map(([, init]) => new Headers(init.headers).get(BACKGROUND_HEADER));
  expect(marks).toEqual([null, '1']);
});
