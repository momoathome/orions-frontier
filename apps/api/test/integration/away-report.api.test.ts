import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { BACKGROUND_HEADER, type AwayReport } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { logbookEntries } from '../../src/lib/db/schema/logbook-entries.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { users } from '../../src/lib/db/schema/users.js';
import { findUserById, markUserSeen } from '../../src/services/auth/index.js';
import { settleTripArrival } from '../../src/services/transport/index.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  setTestResources,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const HOUR = 60 * 60 * 1_000;
const now = Date.now();
const app = await buildTestApp();
const userIds: string[] = [];
let sectorId = '';

before(async () => {
  await runMigrations();
  await initDb();
  sectorId = (await createTestSector()).id;
});
after(async () => {
  await deleteTestData({ userIds, sectorIds: [sectorId] });
  await app.close();
  await closeDb();
});

const player = async (lastSeenAt: Date) => {
  const user = await createTestUser({ lastSeenAt });
  userIds.push(user.id);
  return {
    userId: user.id,
    stationId: (await createTestStation({ userId: user.id, sectorId })).id,
  };
};
const report = async (userId: string) => {
  const response = await app.inject({
    method: 'GET',
    url: '/api/me/away-report',
    headers: authHeaders(app, userId),
  });
  assert.equal(response.statusCode, 200, response.body);
  return response.json<AwayReport | null>();
};
/** Ships land with cargo at the given time, settled by the real arrival code. */
const land = async (
  stationId: string,
  arrivesAt: Date,
  cargoManifest: Record<string, number>,
  purpose: 'mining_return' | 'transport_return' = 'mining_return'
) => {
  const [fleet] = await getDb()
    .select({ id: stationSpacecrafts.id })
    .from(stationSpacecrafts)
    .where(eq(stationSpacecrafts.stationId, stationId));
  assert.ok(fleet);
  const [trip] = await getDb()
    .insert(spacecraftTrips)
    .values({
      stationSpacecraftId: fleet.id,
      groupSize: 1,
      fromType: 'asteroid',
      fromId: randomUUID(),
      toType: 'station',
      toId: stationId,
      departedAt: new Date(arrivesAt.getTime() - HOUR),
      arrivesAt,
      purpose,
      cargoManifest,
    })
    .returning();
  assert.ok(trip);
  assert.equal((await settleTripArrival(trip)).settled, true);
};
const logged = (userId: string, stationId: string, occurredAt: Date, summary: string) =>
  getDb()
    .insert(logbookEntries)
    .values({
      userId,
      stationId,
      eventId: `building_completed:${randomUUID()}:complete`,
      type: 'building_completed',
      summary,
      data: { buildingKey: 'core', newLevel: 5 },
      occurredAt,
    });

test('sums up only the own absence, with what storage could not take', async () => {
  const left = new Date(now - 5 * HOUR);
  const own = await player(left);
  const other = await player(left);
  await setTestResources(own.stationId, { carbon: 4_990, titanium: 0 });

  await land(own.stationId, new Date(now - 6 * HOUR), { titanium: 7 });
  await land(own.stationId, new Date(now - 3 * HOUR), { carbon: 30, titanium: 100 });
  await land(own.stationId, new Date(now - 2 * HOUR), { carbon: 5, titanium: 50 });
  // Freight that comes back is no income, but it can be lost.
  await land(
    own.stationId,
    new Date(now - 2 * HOUR),
    { carbon: 8, titanium: 1 },
    'transport_return'
  );
  await land(other.stationId, new Date(now - 2 * HOUR), { titanium: 999 });
  await logged(own.userId, own.stationId, new Date(now - 6 * HOUR), 'before');
  await logged(own.userId, own.stationId, new Date(now - HOUR), 'during');
  await logged(other.userId, other.stationId, new Date(now - HOUR), 'foreign');

  const first = await report(own.userId);
  assert.ok(first);
  assert.equal(first.since, left.toISOString());
  assert.ok(Date.parse(first.until) >= now);
  assert.deepEqual(first.delivered, { carbon: 10, titanium: 150 });
  assert.deepEqual(first.looted, {});
  assert.deepEqual(first.lost, [{ stationId: own.stationId, resources: { carbon: 33 } }]);
  assert.deepEqual(
    first.entries.map((entry) => entry.summary),
    ['during']
  );

  // A reload in the same visit shows the same period.
  assert.deepEqual(await report(own.userId), first);
});

test('a short gap or an uneventful absence gives no report', async () => {
  const quiet = await player(new Date(now - 5 * HOUR));
  assert.equal(await report(quiet.userId), null);

  const brief = await player(new Date(now - 29 * 60_000));
  await logged(brief.userId, brief.stationId, new Date(now - 60_000), 'just now');
  assert.equal(await report(brief.userId), null);
});

test('a tab in the background is no visit, so the absence lasts until the player looks again', async () => {
  const left = new Date(now - 5 * HOUR);
  const { userId, stationId } = await player(left);
  await logged(userId, stationId, new Date(now - HOUR), 'during');

  const response = await app.inject({
    url: '/api/stations',
    headers: { ...authHeaders(app, userId), [BACKGROUND_HEADER]: '1' },
  });
  assert.equal(response.statusCode, 200, response.body);
  assert.deepEqual((await findUserById(userId))?.lastSeenAt, left);

  const seen = await report(userId);
  assert.equal(seen?.since, left.toISOString());
  assert.deepEqual(
    seen.entries.map((entry) => entry.summary),
    ['during']
  );
});

test('requests at the same moment record one absence, a short gap keeps it', async () => {
  const { userId } = await player(new Date('2026-01-01T08:00:00Z'));
  const stale = await findUserById(userId);
  assert.ok(stale);
  const back = new Date('2026-01-01T12:00:00Z');
  await Promise.all(Array.from({ length: 5 }, () => markUserSeen(stale, back)));
  const later = await findUserById(userId);
  assert.ok(later);
  await markUserSeen(later, new Date('2026-01-01T12:20:00Z'));

  const [row] = await getDb()
    .select({ since: users.awaySince, until: users.awayUntil, seen: users.lastSeenAt })
    .from(users)
    .where(eq(users.id, userId));
  assert.deepEqual(row, {
    since: new Date('2026-01-01T08:00:00Z'),
    until: back,
    seen: new Date('2026-01-01T12:20:00Z'),
  });
});
