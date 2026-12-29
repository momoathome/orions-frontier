import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import type { ErrorResponse } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { users } from '../../src/lib/db/schema/users.js';
import { createApiToken, registerUser } from '../../src/services/auth/index.js';
import { createTestUser, deleteTestData } from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

let app: Awaited<ReturnType<typeof buildTestApp>>;
const userIds: string[] = [];

before(async () => {
  await runMigrations();
  await initDb();
  app = await buildTestApp();
  await app.ready();
});
after(async () => {
  await deleteTestData({ userIds });
  await app.close();
  await closeDb();
});

const someId = randomUUID();

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

/** Every method and address below /api/admin, read from the router itself. */
function adminRoutes(): { method: (typeof METHODS)[number]; url: string }[] {
  const stack: string[] = [];
  return (
    app
      .printRoutes({ commonPrefix: false })
      .split('\n')
      .flatMap((line) => {
        const match = /^([\s│]*)[├└]── (\S+)(?: \(([A-Z, ]+)\))?/.exec(line);
        if (!match) return [];
        const [, indent = '', segment = '', methods = ''] = match;
        stack.length = indent.length / 4;
        stack.push(segment);
        const url = stack.join('');
        if (!url.startsWith('/api/admin/')) return [];
        return METHODS.filter((method) => methods.split(', ').includes(method)).map((method) => ({
          method,
          url: url.replaceAll(/:\w+/g, someId),
        }));
      })
      // The router lists the root of a folder twice, with and without the slash at the end.
      .filter(({ url }) => !url.endsWith('/'))
  );
}

const countFiles = (dir: string): number =>
  readdirSync(dir, { withFileTypes: true, recursive: true }).filter((entry) => entry.isFile())
    .length;

test('every admin route turns away all but the admin login', async () => {
  const routes = adminRoutes();
  const files = countFiles(join(import.meta.dirname, '../../src/routes/admin'));
  assert.equal(routes.length, files);

  const password = 'correct-password';
  const signUp = (name: string) =>
    registerUser(`${name}-${suffix}`, `${name}-${suffix}@x.test`, password);
  const suffix = randomUUID();
  const [player, admin, bot] = await Promise.all([
    signUp('player'),
    signUp('admin'),
    createTestUser({ role: 'bot' }),
  ]);
  userIds.push(player.id, bot.id, admin.id);
  await getDb().update(users).set({ role: 'admin' }).where(eq(users.id, admin.id));
  const bearer = async (userId: string) => ({
    authorization: `Bearer ${(await createApiToken(userId, { name: 'test', password })).token}`,
  });
  const callers = [
    { who: 'nobody', headers: {}, status: 401, code: 'UNAUTHORIZED' },
    { who: 'player', headers: authHeaders(app, player.id), status: 403, code: 'FORBIDDEN' },
    { who: 'bot', headers: authHeaders(app, bot.id), status: 403, code: 'FORBIDDEN' },
    { who: 'player token', headers: await bearer(player.id), status: 403, code: 'FORBIDDEN' },
    { who: 'admin token', headers: await bearer(admin.id), status: 403, code: 'FORBIDDEN' },
  ];
  for (const { method, url } of routes) {
    for (const { who, headers, status, code } of callers) {
      const response = await app.inject({ method, url, headers });
      assert.equal(response.statusCode, status, `${method} ${url} as ${who}`);
      assert.equal(response.json<ErrorResponse>().error.code, code);
    }
  }
  const wrecks = await app.inject({
    url: '/api/admin/wrecks?radius=0',
    headers: authHeaders(app, admin.id),
  });
  assert.equal(wrecks.statusCode, 200, 'the admin login gets in');
});
