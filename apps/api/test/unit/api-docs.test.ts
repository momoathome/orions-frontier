import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { buildApp } from '../../src/app.js';

interface Operation {
  operationId?: string;
  summary?: string;
  security?: object[];
  responses: Record<string, { content?: object }>;
}
interface Spec {
  openapi: string;
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, { type?: string }> };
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

test('the spec is OpenAPI 3.1 and lists every route exactly once', () => {
  assert.equal(spec.openapi, '3.1.0');
  assert.equal(operations.length, countRouteFiles(join(import.meta.dirname, '../../src/routes')));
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
});

test('the docs page loads with its own CSP while the API keeps the strict one', async () => {
  const page = await app.inject('/api/docs/');
  assert.equal(page.statusCode, 200);
  assert.match(String(page.headers['content-type']), /text\/html/);
  assert.match(String(page.headers['content-security-policy']), /script-src 'self'/);
  const api = await app.inject('/api/auth/me');
  assert.equal(api.headers['content-security-policy'], "default-src 'none';frame-ancestors 'none'");
});
