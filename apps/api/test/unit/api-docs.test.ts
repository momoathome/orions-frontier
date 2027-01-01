import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { realtimeEventSchemas, type ErrorResponse } from '@orions-frontier/shared';
import { buildApp } from '../../src/app.js';

interface Operation {
  operationId?: string;
  summary?: string;
  tags?: string[];
  security?: Record<string, string[]>[];
  responses: Record<string, { content?: object }>;
}
interface Spec {
  openapi: string;
  info: { description: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, { type?: string; oneOf?: { title?: string }[] }> };
}

const app = await buildApp({ jwtSecret: 'docs-test-secret', logger: false, realtime: false });
await app.ready();
const spec = (await app.inject('/api/docs/json')).json<Spec>();
const operations = Object.entries(spec.paths).flatMap(([path, methods]) =>
  Object.entries(methods).map(([method, operation]) => ({ path, method, ...operation }))
);
after(() => app.close());

const countRouteFiles = (dir: string): number =>
  readdirSync(dir, { withFileTypes: true }).reduce(
    (sum, entry) =>
      sum +
      (entry.isDirectory()
        ? countRouteFiles(join(dir, entry.name))
        : entry.name.endsWith('.ts')
          ? 1
          : 0),
    0
  );

test('the spec is OpenAPI 3.1 and lists every route but the admin ones exactly once', () => {
  assert.equal(spec.openapi, '3.1.0');
  const routes = join(import.meta.dirname, '../../src/routes');
  assert.equal(operations.length, countRouteFiles(routes) - countRouteFiles(join(routes, 'admin')));
  const ids = operations.map((operation) => operation.operationId);
  assert.ok(ids.every(Boolean), 'every operation has an operationId');
  assert.equal(new Set(ids).size, ids.length, 'operationIds are unique');
  const unnamed = operations.filter((operation) => !operation.summary).map((o) => o.operationId);
  assert.deepEqual(unnamed, [], 'routes without a summary');
});

test('every route documents its success answer and the shared error answer', () => {
  const missing = operations
    .filter(({ responses }) => {
      const success = Object.keys(responses).some((status) => /^2\d\d$/.test(status));
      return !(success && responses['4XX']?.content && responses['5XX']?.content);
    })
    .map(({ operationId }) => operationId);
  assert.deepEqual(missing, [], 'routes without a response schema');
});

test('every $ref points at a component, and only authenticated routes require a token', () => {
  const refs = JSON.stringify(spec).match(/#\/components\/schemas\/[\w-]+/g) ?? [];
  for (const ref of new Set(refs)) {
    assert.ok(spec.components.schemas[ref.split('/').at(-1) ?? ''], `${ref} resolves`);
  }
  const secured = (path: string, method: string) =>
    Boolean(spec.paths[path]?.[method]?.security?.length);
  assert.equal(secured('/api/auth/me', 'get'), true);
  assert.equal(secured('/api/auth/login', 'post'), false);
  assert.equal(secured('/api/health', 'get'), false);
  assert.equal(secured('/api/visits', 'post'), false);
});

test('API tokens read the game, and every GET route left out is left out on purpose', () => {
  const opens = (scheme: string) => (operation: Operation) =>
    operation.security?.some((option) => scheme in option) ?? false;
  const open = operations.filter(opens('apiToken'));
  assert.ok(open.length > 0);
  assert.deepEqual(
    open.filter(({ method }) => method !== 'get').map(({ operationId }) => operationId),
    []
  );
  // A new GET route fails here: open it with `authenticateRead`, or list it if it is private.
  assert.deepEqual(
    operations
      .filter((operation) => operation.method === 'get' && opens('bearerAuth')(operation))
      .filter((operation) => !opens('apiToken')(operation))
      .map(({ path }) => path)
      .sort(),
    [
      '/api/alliances/{id}/posts',
      '/api/alliances/{id}/relations',
      '/api/auth/me',
      '/api/me/alliance',
      '/api/me/api-tokens/',
      '/api/me/away-report',
      '/api/me/blocks/',
      '/api/me/conversations/',
      '/api/me/conversations/{userId}',
      '/api/me/feedback/',
      '/api/me/notifications/',
      '/api/me/onboarding/',
    ]
  );
});

test('of feedback only the part of the player is in the docs', () => {
  assert.deepEqual(
    operations.filter(({ path }) => path.includes('feedback')).map(({ path }) => path),
    ['/api/me/feedback/', '/api/me/feedback/', '/api/me/feedback/seen']
  );
});

test('nothing of the admin panel is in the docs', () => {
  assert.deepEqual(
    operations.filter(({ path }) => path.startsWith('/api/admin')).map(({ path }) => path),
    []
  );
  assert.deepEqual(
    operations.filter(({ tags }) => tags?.includes('admin')).map(({ path }) => path),
    []
  );
  assert.deepEqual(
    Object.keys(spec.components.schemas).filter((name) => /admin/i.test(name)),
    []
  );
});

test('the docs describe every live event', () => {
  const types = Object.keys(realtimeEventSchemas);
  const { oneOf = [] } = spec.components.schemas['RealtimeMessage'] ?? {};
  assert.deepEqual(
    oneOf.map(({ title }) => title),
    types
  );
  const undescribed = types.filter((type) => !spec.info.description.includes(`\`${type}\`: `));
  assert.deepEqual(undescribed, []);
});

test('a client over the request limit gets its own error code', async () => {
  const limited = await buildApp({ jwtSecret: 'docs-test-secret', logger: false, realtime: false });
  try {
    const attempt = () =>
      limited.inject({ method: 'POST', url: '/api/client-errors', payload: {} });
    let response = await attempt();
    for (let i = 0; i < 20; i += 1) response = await attempt();
    assert.equal(response.statusCode, 429);
    assert.equal(response.json<ErrorResponse>().error.code, 'RATE_LIMITED');
  } finally {
    await limited.close();
  }
});

test('the docs page loads with its own CSP while the API keeps the strict one', async () => {
  const page = await app.inject('/api/docs/');
  assert.equal(page.statusCode, 200);
  assert.match(String(page.headers['content-type']), /text\/html/);
  assert.match(String(page.headers['content-security-policy']), /script-src 'self'/);
  const api = await app.inject('/api/auth/me');
  assert.equal(api.headers['content-security-policy'], "default-src 'none';frame-ancestors 'none'");
});
