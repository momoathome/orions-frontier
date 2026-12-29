import { expect, test } from 'vitest';
import { ApiError } from '../../src/shared/api/api-client';
import { toReport } from '../../src/shared/lib/error-report';

const report = (error: unknown) => toReport(error, '/map', 'abc123');

test('expected failures are no reports', () => {
  expect(report(new ApiError(400, null, 'Bad Request'))).toBeNull();
  expect(report(new TypeError('Failed to fetch'))).toBeNull();
  expect(report(new DOMException('timed out', 'TimeoutError'))).toBeNull();
});

test('addresses lose query and fragment, positions in the file stay', () => {
  const error = new Error('bad https://game.example/reset-password#secret-token');
  error.stack = 'at f (https://game.example/assets/map.js?t=1:12:34)';
  expect(report(error)).toEqual({
    message: 'Error: bad https://game.example/reset-password',
    stack: 'at f (https://game.example/assets/map.js:12:34)',
    path: '/map',
    release: 'abc123',
  });
});

test('the account id in the address of a player page stays out', () => {
  const id = '38a95411-7f4f-44b8-b333-50aa94736346';
  const sent = toReport(
    new Error(`no route /admin/players/${id}`),
    `/admin/players/${id}/empire`,
    'x'
  );
  expect(sent).toMatchObject({
    message: 'Error: no route /admin/players/:id',
    path: '/admin/players/:id/empire',
  });
  expect(JSON.stringify(sent)).not.toContain(id);
});

test('repeats and floods stop, long texts are cut', () => {
  const once = 'x'.repeat(600);
  expect(report(once)?.message).toHaveLength(500);
  expect(report(once)).toBeNull();
  const sent = Array.from({ length: 20 }, (_, i) => report(`flood ${i}`)).filter(Boolean);
  expect(sent.length).toBeLessThan(10);
});
