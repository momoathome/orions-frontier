import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { eq, inArray, sql } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import {
  asteroidAssignments,
  asteroids,
  asteroidVeins,
} from '../../src/lib/db/schema/asteroids.js';
import { combatMissions } from '../../src/lib/db/schema/combat-missions.js';
import { sectors } from '../../src/lib/db/schema/sectors.js';
import { userResearch } from '../../src/lib/db/schema/user-research.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { stationResources } from '../../src/lib/db/schema/station-resources.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import { users } from '../../src/lib/db/schema/users.js';
import { getAsteroidById, getVisibleChunkAsteroids } from '../../src/services/world/asteroid.js';
import { researchModifiers } from '@orions-frontier/game-config';
import { startAttack } from '../../src/services/combat/combat.js';
import {
  createAsteroidAssignment,
  getStationMiningAssignments,
} from '../../src/services/mining/assignment.js';
import { getUserScannerCoverages } from '../../src/services/station/scanner-coverage.js';
import { starterStationVisualProfile } from '../../src/services/station/visual.js';
import {
  getVisibleChunkStations,
  getVisibleWorldMovements,
} from '../../src/services/world/world.js';
import { buildTestApp } from '../helpers/test-app.js';

const viewerId = randomUUID();
const targetId = randomUUID();
const sectorId = randomUUID();
const viewerStationId = randomUUID();
const remoteViewerStationId = randomUUID();
const visibleTargetStationId = randomUUID();
const hiddenTargetStationId = randomUUID();
const viewerFleetId = randomUUID();
const targetFleetId = randomUUID();
const visibleAsteroidId = randomUUID();
const hiddenAsteroidId = randomUUID();
const visibleWreckId = randomUUID();
const hiddenWreckId = randomUUID();
const viewerSalvagerId = randomUUID();
const tripId = randomUUID();
const now = new Date('2026-07-22T12:00:00Z');
const range = { minChunkX: -2, maxChunkX: 14, minChunkY: -2, maxChunkY: 2 };

before(async () => {
  await runMigrations();
  await initDb();
  const db = getDb();
  await db.insert(users).values([
    {
      id: viewerId,
      username: `scanner-viewer-${viewerId.slice(0, 8)}`,
      email: `scanner-viewer-${viewerId}@example.test`,
      passwordHash: 'unused',
    },
    {
      id: targetId,
      username: `scanner-target-${targetId.slice(0, 8)}`,
      email: `scanner-target-${targetId}@example.test`,
      passwordHash: 'unused',
    },
  ]);
  await db.insert(sectors).values({
    id: sectorId,
    sectorX: 900,
    sectorY: 900,
    seed: sectorId,
  });
  await db.insert(stations).values([
    {
      id: viewerStationId,
      userId: viewerId,
      sectorId,
      name: 'Viewer',
      x: 0,
      y: 0,
      chunkX: 0,
      chunkY: 0,
    },
    {
      id: remoteViewerStationId,
      userId: viewerId,
      sectorId,
      name: 'Remote Viewer',
      x: 10_000,
      y: 0,
      chunkX: 10,
      chunkY: 0,
    },
    {
      id: visibleTargetStationId,
      userId: targetId,
      sectorId,
      name: 'Visible Target',
      x: 1_500,
      y: 0,
      chunkX: 1,
      chunkY: 0,
    },
    {
      id: hiddenTargetStationId,
      userId: targetId,
      sectorId,
      name: 'Hidden Target',
      x: 5_000,
      y: 0,
      chunkX: 5,
      chunkY: 0,
    },
  ]);
  await db.insert(stationBuildings).values([
    { stationId: viewerStationId, buildingKey: 'scanner', level: 3 },
    { stationId: remoteViewerStationId, buildingKey: 'scanner', level: 5 },
  ]);
  await db.insert(stationSpacecrafts).values([
    {
      id: viewerFleetId,
      stationId: viewerStationId,
      spacecraftKey: 'mole',
      amount: 1,
    },
    { id: viewerSalvagerId, stationId: viewerStationId, spacecraftKey: 'collector', amount: 1 },
    {
      id: targetFleetId,
      stationId: visibleTargetStationId,
      spacecraftKey: 'mole',
      amount: 1,
      lockedAmount: 1,
    },
  ]);
  await db.insert(asteroids).values([
    {
      id: visibleAsteroidId,
      sectorId,
      x: 1_900,
      y: 0,
      chunkX: 1,
      chunkY: 0,
      size: 'small',
    },
    {
      id: hiddenAsteroidId,
      sectorId,
      x: 2_100,
      y: 0,
      chunkX: 2,
      chunkY: 0,
      size: 'small',
    },
    {
      id: visibleWreckId,
      sectorId,
      x: 1_700,
      y: 0,
      chunkX: 1,
      chunkY: 0,
      size: 'small',
      kind: 'debris',
    },
    {
      id: hiddenWreckId,
      sectorId,
      x: 2_300,
      y: 0,
      chunkX: 2,
      chunkY: 0,
      size: 'small',
      kind: 'debris',
    },
  ]);
  await db.insert(asteroidVeins).values([
    {
      asteroidId: visibleWreckId,
      veinType: 'primary',
      resourceKey: 'titanium',
      remainingAmount: 50,
    },
    {
      asteroidId: hiddenWreckId,
      veinType: 'primary',
      resourceKey: 'titanium',
      remainingAmount: 50,
    },
    {
      asteroidId: visibleAsteroidId,
      veinType: 'primary',
      resourceKey: 'carbon',
      remainingAmount: 100,
    },
    {
      asteroidId: hiddenAsteroidId,
      veinType: 'primary',
      resourceKey: 'carbon',
      remainingAmount: 100,
    },
  ]);
  await db.insert(spacecraftTrips).values({
    id: tripId,
    stationSpacecraftId: targetFleetId,
    groupSize: 1,
    fromType: 'station',
    fromId: visibleTargetStationId,
    fromX: 2_500,
    fromY: 0,
    toType: 'station',
    toId: hiddenTargetStationId,
    toX: -2_500,
    toY: 0,
    departedAt: new Date(now.getTime() - 5_000),
    arrivesAt: new Date(now.getTime() + 5_000),
    purpose: 'combat',
  });
});

after(async () => {
  const db = getDb();
  await db
    .delete(spacecraftTrips)
    .where(inArray(spacecraftTrips.stationSpacecraftId, [viewerFleetId, targetFleetId]));
  // Trips before assignments, like the arrival worker locks them, so a dev worker settling a
  // test trip concurrently cannot deadlock this cleanup.
  await db.transaction(async (tx) => {
    const testAssignments = tx
      .select({ id: asteroidAssignments.id })
      .from(asteroidAssignments)
      .where(inArray(asteroidAssignments.asteroidId, [visibleAsteroidId, hiddenAsteroidId]));
    await tx.delete(spacecraftTrips).where(inArray(spacecraftTrips.assignmentId, testAssignments));
    await tx
      .delete(asteroidAssignments)
      .where(inArray(asteroidAssignments.asteroidId, [visibleAsteroidId, hiddenAsteroidId]));
  });
  await db.delete(asteroids).where(eq(asteroids.sectorId, sectorId));
  await db
    .delete(stationBuildings)
    .where(inArray(stationBuildings.stationId, [viewerStationId, remoteViewerStationId]));
  await db
    .delete(stationSpacecrafts)
    .where(inArray(stationSpacecrafts.id, [viewerFleetId, viewerSalvagerId, targetFleetId]));
  // A dev worker settling a test trip may have credited cargo to a test station.
  await db
    .delete(stationResources)
    .where(
      inArray(
        stationResources.stationId,
        db.select({ id: stations.id }).from(stations).where(eq(stations.sectorId, sectorId))
      )
    );
  await db.delete(stations).where(eq(stations.sectorId, sectorId));
  await db.delete(users).where(inArray(users.id, [viewerId, targetId]));
  await db.delete(sectors).where(eq(sectors.id, sectorId));
  await closeDb();
});

test('each station keeps its own scanner range', async () => {
  const coverages = await getUserScannerCoverages(viewerId);
  assert.deepEqual(
    coverages
      .map(({ stationId, range: scannerRange }) => ({ stationId, scannerRange }))
      .sort((left, right) => left.stationId.localeCompare(right.stationId)),
    [
      { stationId: viewerStationId, scannerRange: 2_000 },
      { stationId: remoteViewerStationId, scannerRange: 3_000 },
    ].sort((left, right) => left.stationId.localeCompare(right.stationId))
  );
});

test('the map lists everything while the scanner decides the detail level', async () => {
  const coverages = await getUserScannerCoverages(viewerId);
  const [listedAsteroids, listedStations] = await Promise.all([
    getVisibleChunkAsteroids(range, coverages, researchModifiers({}).visibleResources),
    getVisibleChunkStations(range, viewerId, coverages),
  ]);

  const scannedAsteroid = listedAsteroids.find(({ id }) => id === visibleAsteroidId);
  assert.equal(scannedAsteroid?.scanned, true);
  assert.equal(scannedAsteroid.size, 'small');
  assert.equal(scannedAsteroid.primaryResourceKey, 'carbon');
  assert.deepEqual(
    listedAsteroids.find(({ id }) => id === hiddenAsteroidId),
    {
      id: hiddenAsteroidId,
      x: 2_100,
      y: 0,
      chunkX: 2,
      chunkY: 0,
      scanned: false,
      size: 'small',
      kind: 'asteroid',
      primaryResourceKey: null,
      remainingFraction: null,
    }
  );

  const scannedStation = listedStations.find(({ id }) => id === visibleTargetStationId);
  const unscannedStation = listedStations.find(({ id }) => id === hiddenTargetStationId);
  assert.equal(scannedStation?.scanned, true);
  assert.equal(unscannedStation?.scanned, false);
  assert.equal(unscannedStation.name, 'Hidden Target');
  assert.equal(unscannedStation.integrity, null);
  assert.equal(unscannedStation.coreProtected, null);
  assert.match(scannedStation.ownerName, /^scanner-target-/);
  assert.equal(unscannedStation.ownerName, scannedStation.ownerName);
  assert.equal(unscannedStation.ownerType, 'player');
  assert.deepEqual(unscannedStation.visualProfile, starterStationVisualProfile());

  assert.equal((await getAsteroidById(visibleAsteroidId, viewerId))?.veins.length, 1);
  const hiddenDetail = await getAsteroidById(hiddenAsteroidId, viewerId);
  assert.equal(hiddenDetail?.scanned, false);
  // Size shows from afar; composition needs the scanner.
  assert.equal(hiddenDetail.size, 'small');
  assert.deepEqual(hiddenDetail.veins, []);
});

test('blind mining reveals an unscanned asteroid once the first cargo heads home', async () => {
  const created = await createAsteroidAssignment({
    userId: viewerId,
    stationId: viewerStationId,
    asteroidId: hiddenAsteroidId,
    spacecraftKey: 'mole',
    assignedAmount: 1,
  });
  assert.ok('id' in created);
  assert.equal((await getAsteroidById(hiddenAsteroidId, viewerId))?.scanned, false);

  // The station's assignment list keeps the blind asteroid's resource and reserve hidden.
  const [scannedAssignment] = await getDb()
    .insert(asteroidAssignments)
    .values({ asteroidId: visibleAsteroidId, stationId: viewerStationId, spacecraftKey: 'mole' })
    .returning();
  const listed = await getStationMiningAssignments(viewerStationId, viewerId);
  const blind = listed.find(({ id }) => id === created.id);
  const known = listed.find(({ id }) => id === scannedAssignment?.id);
  assert.deepEqual(
    [blind?.asteroidSize, blind?.asteroidPrimaryResourceKey, blind?.asteroidRemainingAmount],
    ['small', null, null]
  );
  assert.deepEqual(
    [known?.asteroidSize, known?.asteroidPrimaryResourceKey, known?.asteroidRemainingAmount],
    ['small', 'carbon', 100]
  );
  await getDb()
    .delete(asteroidAssignments)
    .where(eq(asteroidAssignments.id, scannedAssignment?.id ?? ''));

  // Outside the scanner a co-miner's cargo stays out of the viewer's in-transit total.
  const [foreignAssignment] = await getDb()
    .insert(asteroidAssignments)
    .values({
      asteroidId: hiddenAsteroidId,
      stationId: visibleTargetStationId,
      spacecraftKey: 'mole',
      status: 'traveling_to_station',
    })
    .returning();
  await getDb()
    .insert(spacecraftTrips)
    .values({
      stationSpacecraftId: targetFleetId,
      assignmentId: foreignAssignment?.id,
      groupSize: 1,
      fromType: 'asteroid',
      fromId: hiddenAsteroidId,
      fromX: 2_100,
      fromY: 0,
      toType: 'station',
      toId: visibleTargetStationId,
      toX: 1_500,
      toY: 0,
      departedAt: now,
      arrivesAt: new Date(now.getTime() + 3_600_000),
      purpose: 'mining_return',
      cargoManifest: { carbon: 10 },
    });
  const blindDetail = await getAsteroidById(hiddenAsteroidId, viewerId);
  assert.equal(blindDetail?.operationsVisible, true);
  assert.deepEqual(blindDetail.inTransit, {});
  assert.deepEqual(
    blindDetail.assignments.map(({ id }) => id),
    [created.id]
  );
  await getDb().transaction(async (tx) => {
    const foreignId = foreignAssignment?.id ?? '';
    await tx.delete(spacecraftTrips).where(eq(spacecraftTrips.assignmentId, foreignId));
    await tx.delete(asteroidAssignments).where(eq(asteroidAssignments.id, foreignId));
  });

  await getDb()
    .insert(spacecraftTrips)
    .values({
      stationSpacecraftId: viewerFleetId,
      assignmentId: created.id,
      groupSize: 1,
      fromType: 'asteroid',
      fromId: hiddenAsteroidId,
      fromX: 2_100,
      fromY: 0,
      toType: 'station',
      toId: viewerStationId,
      toX: 0,
      toY: 0,
      departedAt: now,
      arrivesAt: new Date(now.getTime() + 60_000),
      purpose: 'mining_return',
    });

  const revealed = await getAsteroidById(hiddenAsteroidId, viewerId);
  assert.equal(revealed?.scanned, true);
  assert.equal(revealed.veins.length, 1);
  assert.equal((await getAsteroidById(hiddenAsteroidId, targetId))?.scanned, false);

  // Stop the blind mining again so a running dev worker cannot mine out the shared fixture.
  await getDb().transaction(async (tx) => {
    await tx.delete(spacecraftTrips).where(eq(spacecraftTrips.assignmentId, created.id));
    await tx.delete(asteroidAssignments).where(eq(asteroidAssignments.id, created.id));
  });
});

test('debris exists only inside coverage and only salvagers work it', async () => {
  const coverages = await getUserScannerCoverages(viewerId);
  const listed = await getVisibleChunkAsteroids(
    range,
    coverages,
    researchModifiers({}).visibleResources
  );
  assert.equal(listed.find(({ id }) => id === visibleWreckId)?.kind, 'debris');
  assert.equal(
    listed.some(({ id }) => id === hiddenWreckId),
    false
  );
  assert.equal((await getAsteroidById(visibleWreckId, viewerId))?.kind, 'debris');
  assert.equal(await getAsteroidById(hiddenWreckId, viewerId), null);

  const assign = (asteroidId: string, spacecraftKey: string) =>
    createAsteroidAssignment({
      userId: viewerId,
      stationId: viewerStationId,
      asteroidId,
      spacecraftKey,
      assignedAmount: 1,
    });
  await assert.rejects(assign(hiddenWreckId, 'collector'), /Asteroid not found/);
  await assert.rejects(assign(visibleWreckId, 'mole'), /Only salvagers recover debris/);
  await assert.rejects(assign(visibleAsteroidId, 'collector'), /Only miners work asteroids/);
});

test('an attack flies blind past the scanner', async () => {
  await assert.rejects(
    startAttack({
      userId: viewerId,
      stationId: viewerStationId,
      targetStationId: hiddenTargetStationId,
      fleet: { javelin: 1 },
    }),
    // Past the scanner: only the new owner's attack protection stops this one.
    /Target account is protected from attacks/
  );
});

test('foreign movement is a route-free contact while the owner keeps its full trip', async () => {
  const contactAt = async (when: Date) =>
    (await getVisibleWorldMovements(range, viewerId, when)).find(({ id }) => id === tripId);
  // Outside the scanner an attack is still seen moving, but not identified.
  const departing = await contactAt(new Date(now.getTime() - 5_000));
  assert.equal(departing?.kind === 'radar_contact' && departing.signature, null);
  const contact = await contactAt(now);
  assert.equal(contact?.kind, 'radar_contact');
  assert.equal(contact.signature, 'miner');
  assert.deepEqual(
    { x: contact.x, y: contact.y },
    {
      x: 0,
      y: 0,
    }
  );
  for (const privateField of [
    'fromX',
    'toX',
    'groupSize',
    'ownerType',
    'cargoManifest',
    'assignmentId',
  ]) {
    assert.equal(privateField in contact, false);
  }
  // On arrival it sits at x -2,500, outside the requested chunks.
  assert.equal(await contactAt(new Date(now.getTime() + 5_000)), undefined);

  const [ownTrip] = (await getVisibleWorldMovements(range, targetId, now)).filter(
    ({ id }) => id === tripId
  );
  assert.equal(ownTrip?.kind, 'own_trip');
  assert.equal(ownTrip.fromX, 2_500);
  assert.equal(ownTrip.toX, -2_500);
});

test('a scanner sizes up a fleet; Signature Analysis breaks down only an attack on you', async () => {
  const attackTripId = randomUUID();
  const missionId = randomUUID();
  const realNow = new Date();
  const db = getDb();
  // An hour of flight, so a running API worker cannot settle the trip during the test.
  await db.insert(spacecraftTrips).values({
    id: attackTripId,
    stationSpacecraftId: targetFleetId,
    groupSize: 32,
    fromType: 'station',
    fromId: visibleTargetStationId,
    fromX: 1_500,
    fromY: 0,
    toType: 'station',
    toId: viewerStationId,
    toX: 0,
    toY: 0,
    departedAt: new Date(realNow.getTime() - 5_000),
    arrivesAt: new Date(realNow.getTime() + 3_600_000),
    purpose: 'combat',
  });
  await db.insert(combatMissions).values({
    id: missionId,
    userId: targetId,
    attackerStationId: visibleTargetStationId,
    defenderStationId: viewerStationId,
    outboundTripId: attackTripId,
    attackerFleet: { javelin: 30, ares: 2 },
    attackerAmount: 32,
  });
  const seen = async (userId: string, id: string, when: Date) =>
    (await getVisibleWorldMovements(range, userId, when)).find((movement) => movement.id === id);
  try {
    const blind = await seen(viewerId, attackTripId, realNow);
    assert.equal(blind?.kind, 'radar_contact');
    assert.equal(blind.sizeClass, 'medium');
    assert.equal('formation' in blind || 'fleet' in blind, false);

    const own = await seen(targetId, attackTripId, realNow);
    assert.equal(own?.kind, 'own_trip');
    assert.deepEqual(own.formation, { light: 30, capital: 2 });

    await db
      .insert(userResearch)
      .values({ userId: viewerId, technologyKey: 'signature_analysis', level: 1 });
    const analysed = await seen(viewerId, attackTripId, realNow);
    assert.equal(analysed?.kind === 'radar_contact' && analysed.formation?.capital, 2);
    assert.deepEqual(analysed?.kind === 'radar_contact' && analysed.fleet, {
      javelin: 30,
      ares: 2,
    });
    // An attack on someone else stays a size class.
    const passing = await seen(viewerId, tripId, now);
    assert.equal(passing?.kind === 'radar_contact' && passing.sizeClass, 'small');
    assert.equal(passing && ('formation' in passing || 'fleet' in passing), false);
  } finally {
    await db.delete(userResearch).where(eq(userResearch.userId, viewerId));
    await db.delete(combatMissions).where(eq(combatMissions.id, missionId));
    await db.delete(spacecraftTrips).where(eq(spacecraftTrips.id, attackTripId));
  }
});

test('foreign civil traffic outside the scanner is an anonymous blip', async () => {
  const miningTripId = randomUUID();
  // An hour ahead, so a running API worker cannot settle the trip during the test.
  const later = new Date(now.getTime() + 3_600_000);
  await getDb()
    .insert(spacecraftTrips)
    .values({
      id: miningTripId,
      stationSpacecraftId: targetFleetId,
      groupSize: 1,
      fromType: 'station',
      fromId: visibleTargetStationId,
      fromX: 2_500,
      fromY: 0,
      toType: 'station',
      toId: hiddenTargetStationId,
      toX: -2_500,
      toY: 0,
      departedAt: new Date(later.getTime() - 5_000),
      arrivesAt: new Date(later.getTime() + 5_000),
      purpose: 'mining_return',
      cargoManifest: { carbon: 10 },
    });

  const movements = (when: Date) =>
    getVisibleWorldMovements(range, viewerId, when).then((all) =>
      all.filter(({ id }) => id === miningTripId)
    );
  const [blip] = await movements(new Date(later.getTime() - 5_000));
  assert.equal(blip?.kind, 'radar_contact');
  assert.equal(blip.signature, null);
  for (const privateField of ['fromX', 'toX', 'groupSize', 'ownerType', 'cargoManifest']) {
    assert.equal(privateField in blip, false);
  }
  const [scanned] = await movements(later);
  assert.equal(scanned?.kind === 'radar_contact' && scanned.signature, 'miner');
  await getDb().delete(spacecraftTrips).where(eq(spacecraftTrips.id, miningTripId));
});

test('a trip crossing the view stays visible although both endpoints lie outside it', async () => {
  const crossingRange = { minChunkX: -1, maxChunkX: 0, minChunkY: -1, maxChunkY: 0 };
  const farRange = { minChunkX: 40, maxChunkX: 41, minChunkY: 40, maxChunkY: 41 };
  assert.equal(
    (await getVisibleWorldMovements(crossingRange, targetId, now)).some(({ id }) => id === tripId),
    true
  );
  assert.equal(
    (await getVisibleWorldMovements(farRange, targetId, now)).some(({ id }) => id === tripId),
    false
  );
});

test('dev scanner bypass projects the requested chunks without scanner coverage', async () => {
  const [visibleAsteroids, visibleStations, hiddenMovement, hiddenAsteroid] = await Promise.all([
    getVisibleChunkAsteroids(range, [], [], undefined, true),
    getVisibleChunkStations(range, viewerId, [], undefined, true),
    getVisibleWorldMovements(range, viewerId, new Date(now.getTime() - 5_000), true),
    getAsteroidById(hiddenAsteroidId, viewerId, true),
  ]);

  assert.equal(
    visibleAsteroids.some(({ id }) => id === hiddenAsteroidId),
    true
  );
  assert.equal(
    visibleStations.some(({ id }) => id === hiddenTargetStationId),
    true
  );
  assert.equal(
    visibleAsteroids.some(({ id }) => id === hiddenWreckId),
    true
  );
  assert.equal(
    hiddenMovement.some(({ id }) => id === tripId),
    true
  );
  assert.equal(hiddenAsteroid?.id, hiddenAsteroidId);

  const app = await buildTestApp();
  try {
    await app.ready();
    // The token claims admin, but only the role stored for the account counts.
    const request = () =>
      app.inject({
        method: 'GET',
        url: `/api/asteroids/${hiddenAsteroidId}?scannerBypass=true`,
        headers: { authorization: `Bearer ${app.jwt.sign({ userId: viewerId, role: 'admin' })}` },
      });

    const asPlayer = await request();
    assert.equal(asPlayer.statusCode, 200);
    assert.equal(asPlayer.json().scanned, false);

    await getDb().update(users).set({ role: 'admin' }).where(eq(users.id, viewerId));
    try {
      const asAdmin = await request();
      assert.equal(asAdmin.statusCode, 200);
      assert.equal(asAdmin.json().id, hiddenAsteroidId);
      assert.equal(asAdmin.json().scanned, true);
    } finally {
      await getDb().update(users).set({ role: 'player' }).where(eq(users.id, viewerId));
    }
  } finally {
    await app.close();
  }
});

test('world visibility tables expose the required candidate indexes', async () => {
  const rows = await getDb().execute<{ indexname: string }>(sql`
    select indexname
    from pg_indexes
    where schemaname = 'public'
      and indexname in (
        'asteroids_chunk_idx',
        'stations_chunk_idx',
        'spacecraft_trips_active_arrives_at_idx'
      )
  `);
  assert.deepEqual(rows.map(({ indexname }) => indexname).sort(), [
    'asteroids_chunk_idx',
    'spacecraft_trips_active_arrives_at_idx',
    'stations_chunk_idx',
  ]);
});

test('over HTTP a contact outside coverage carries only its radar fields', async () => {
  const blipId = randomUUID();
  const realNow = Date.now();
  await getDb()
    .insert(spacecraftTrips)
    .values({
      id: blipId,
      stationSpacecraftId: targetFleetId,
      groupSize: 1,
      fromType: 'station',
      fromId: visibleTargetStationId,
      fromX: 2_500,
      fromY: 0,
      toType: 'station',
      toId: hiddenTargetStationId,
      toX: -2_500,
      toY: 0,
      departedAt: new Date(realNow - 5_000),
      arrivesAt: new Date(realNow + 3_600_000),
      purpose: 'mining_return',
      cargoManifest: { carbon: 10 },
    });
  const app = await buildTestApp();
  try {
    const query = 'minChunkX=-2&maxChunkX=14&minChunkY=-2&maxChunkY=2';
    const headers = {
      authorization: `Bearer ${app.jwt.sign({ userId: viewerId, role: 'player' })}`,
    };
    const trips = await app.inject({ url: `/api/world/trips?${query}`, headers });
    assert.equal(trips.statusCode, 200);
    const blip = trips.json<{ id: string }[]>().find(({ id }) => id === blipId);
    assert.deepEqual(Object.keys(blip ?? {}).sort(), [
      'id',
      'kind',
      'observedAt',
      'signature',
      'velocityX',
      'velocityY',
      'x',
      'y',
    ]);

    const chunks = await app.inject({ url: `/api/world/chunks?${query}`, headers });
    assert.equal(chunks.statusCode, 200);
    const hidden = chunks
      .json<{ stations: { id: string; scanned: boolean; integrity: number | null }[] }>()
      .stations.find(({ id }) => id === hiddenTargetStationId);
    assert.equal(hidden?.scanned, false);
    assert.equal(hidden.integrity, null);
  } finally {
    await app.close();
    await getDb().delete(spacecraftTrips).where(eq(spacecraftTrips.id, blipId));
  }
});
