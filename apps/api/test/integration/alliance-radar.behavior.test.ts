import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { resolveGameExecutionContext } from '../../src/lib/game-execution-context.js';
import { asteroids, asteroidVeins } from '../../src/lib/db/schema/asteroids.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { userResearch } from '../../src/lib/db/schema/user-research.js';
import {
  acceptRequest,
  applyToAlliance,
  createAlliance,
  getMyAlliance,
  removeAllianceMember,
} from '../../src/services/alliance/index.js';
import { destroyStation } from '../../src/services/combat/destruction.js';
import { completeDueBuildings } from '../../src/services/station/completion.js';
import { completeDueResearch } from '../../src/services/station/research-queue.js';
import { creditStationResources, insertSeededStation } from '../../src/services/station/index.js';
import {
  getUserScannerCoverages,
  listScannerCircles,
} from '../../src/services/station/scanner-coverage.js';
import { getAsteroidById } from '../../src/services/world/asteroid.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  grantResearch,
} from '../helpers/fixtures.js';

const userIds: string[] = [];
const sectorIds: string[] = [];
const oldDate = new Date(Date.now() - 48 * 60 * 60 * 1_000);

before(async () => {
  await runMigrations();
  await initDb();
});

after(async () => {
  await deleteTestData({ userIds, sectorIds });
  await closeDb();
});

/** A founder's alliance with a station at x 0 and a player with a station at x 10 000. */
async function setup() {
  const [founder, player] = await Promise.all(
    [1, 2].map(() => createTestUser({ createdAt: oldDate }))
  );
  userIds.push(founder!.id, player!.id);
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const [own, far] = await Promise.all([
    createTestStation({ userId: founder!.id, sectorId: sector.id, name: 'Own' }),
    createTestStation({ userId: player!.id, sectorId: sector.id, name: 'Far', x: 10_000 }),
  ]);
  const tag = `R${Math.random().toString(36).slice(2, 6)}`;
  const alliance = (await createAlliance(founder!.id, { tag, name: `Alliance ${tag}` })).alliance!;
  const join = async () => {
    await applyToAlliance(player!.id, alliance.id, '');
    const request = (await getMyAlliance(founder!.id)).requests.find(
      (r) => r.userId === player!.id
    );
    await acceptRequest(founder!.id, request!.id);
  };
  return { founderId: founder!.id, playerId: player!.id, sector, own, far, alliance, join };
}

/** What the founder sees through, as `stationId:range`; each call also fills the radar cache. */
const circles = async (userId: string) =>
  (await getUserScannerCoverages(userId)).map((c) => `${c.stationId}:${Math.round(c.range)}`);

test('a member sees debris only an ally scans with Linked Alliance Scanner, and loses it on removal', async () => {
  const { founderId, playerId, sector, alliance, join } = await setup();
  const debrisId = randomUUID();
  await getDb().insert(asteroids).values({
    id: debrisId,
    sectorId: sector.id,
    x: 10_100,
    y: 0,
    chunkX: 10,
    chunkY: 0,
    kind: 'debris',
    size: 'small',
  });
  await getDb().insert(asteroidVeins).values({
    asteroidId: debrisId,
    veinType: 'primary',
    resourceKey: 'titanium',
    remainingAmount: 50,
  });

  assert.equal(await getAsteroidById(debrisId, founderId), null, 'no alliance, no radar');
  await join();
  assert.equal(await getAsteroidById(debrisId, founderId), null, 'alliance without research');
  await grantResearch(founderId, { linked_alliance_scanner: 1 });
  assert.equal((await getAsteroidById(debrisId, founderId))?.scanned, true);
  await removeAllianceMember(founderId, alliance.id, playerId);
  assert.equal(await getAsteroidById(debrisId, founderId), null);
});

test('every coverage change reaches the cached alliance radar at once', async () => {
  const { founderId, playerId, sector, own, far, alliance, join } = await setup();
  const context = resolveGameExecutionContext();
  await grantResearch(founderId, { linked_alliance_scanner: 1 });
  assert.deepEqual(await circles(founderId), [`${own.id}:1000`]);

  await join();
  assert.deepEqual((await circles(founderId)).sort(), [`${own.id}:1000`, `${far.id}:1000`].sort());
  // The map draws the members' circles apart from the own ones.
  const drawn = await listScannerCircles(founderId);
  assert.deepEqual(
    drawn.map((c) => `${c.stationId}:${c.own}`).sort(),
    [`${own.id}:true`, `${far.id}:false`].sort()
  );

  await getDb()
    .update(stationBuildings)
    .set({ upgradeEndsAt: new Date(Date.now() - 1_000), upgradePaidCost: [] })
    .where(
      and(eq(stationBuildings.stationId, far.id), eq(stationBuildings.buildingKey, 'scanner'))
    );
  await completeDueBuildings(new Date());
  assert.ok((await circles(founderId)).includes(`${far.id}:1500`), 'scanner upgrade');

  await getDb()
    .insert(userResearch)
    .values({
      userId: playerId,
      technologyKey: 'sensor_arrays',
      startedAt: new Date(Date.now() - 2_000),
      completesAt: new Date(Date.now() - 1_000),
      paidByStationId: far.id,
      paidCost: [],
    });
  await completeDueResearch(new Date(), { credit: creditStationResources });
  const researched = (await circles(founderId)).find((c) => c.startsWith(far.id));
  assert.ok(Number(researched?.split(':')[1]) > 1500, 'Sensor Arrays');
  assert.ok((await circles(founderId)).includes(`${own.id}:1000`), 'per owner research');

  const colony = await getDb().transaction((tx) =>
    insertSeededStation(
      tx,
      { userId: playerId, name: 'Colony', sectorId: sector.id, x: 20_000, y: 0 },
      context
    )
  );
  assert.ok(
    (await circles(founderId)).some((c) => c.startsWith(colony.id)),
    'station founded'
  );

  await getDb().transaction((tx) =>
    destroyStation(tx, { id: colony.id, userId: playerId }, context)
  );
  assert.ok(!(await circles(founderId)).some((c) => c.startsWith(colony.id)), 'station destroyed');

  await removeAllianceMember(playerId, alliance.id, playerId);
  assert.deepEqual(await circles(founderId), [`${own.id}:1000`], 'member left');
  assert.ok((await circles(playerId)).every((c) => !c.startsWith(own.id)));
});
