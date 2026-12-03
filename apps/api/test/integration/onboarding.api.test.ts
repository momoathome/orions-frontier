import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { ErrorResponse, OnboardingState } from '@orions-frontier/shared';
import { closeDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const app = await buildTestApp();
let userId = '';
let sectorId = '';

before(async () => {
  await runMigrations();
  await initDb();
  userId = (await createTestUser()).id;
  sectorId = (await createTestSector()).id;
  await createTestStation({ userId, sectorId });
});

after(async () => {
  await deleteTestData({ userIds: [userId], sectorIds: [sectorId] });
  await app.close();
  await closeDb();
});

test('beginner missions are read, rejected with a reason, hidden and shown again over HTTP', async () => {
  const headers = authHeaders(app, userId);

  const state = await app.inject({ url: '/api/me/onboarding', headers });
  assert.equal(state.statusCode, 200);
  const body = state.json<OnboardingState>();
  assert.equal(body.current, 'assign_miner');
  assert.ok(body.protectedUntil, 'a new account is protected');

  const claim = await app.inject({
    method: 'POST',
    url: '/api/me/onboarding/claims',
    headers,
    payload: { missionKey: 'assign_miner' },
  });
  assert.equal(claim.statusCode, 400);
  assert.deepEqual(claim.json<ErrorResponse>().error.details, { reason: 'not_done' });

  const hide = await app.inject({ method: 'POST', url: '/api/me/onboarding/hide', headers });
  assert.equal(hide.statusCode, 204);
  const hidden = await app.inject({ url: '/api/me/onboarding', headers });
  assert.equal(hidden.statusCode, 200);
  assert.equal(hidden.json(), null);

  const show = await app.inject({ method: 'POST', url: '/api/me/onboarding/show', headers });
  assert.equal(show.statusCode, 204);
  const shown = await app.inject({ url: '/api/me/onboarding', headers });
  assert.equal(shown.json<OnboardingState>().current, 'assign_miner');
});
