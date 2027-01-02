import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import {
  ErrorCode,
  type AdminActionPage,
  type AdminMoveTargets,
  type AdminPlayerAccount,
  type ErrorResponse,
  type LogbookEntry,
} from '@orions-frontier/shared';
import { eq } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { adminActions } from '../../src/lib/db/schema/admin-actions.js';
import {
  asteroidAssignments,
  asteroids,
  asteroidVeins,
} from '../../src/lib/db/schema/asteroids.js';
import { combatMissions } from '../../src/lib/db/schema/combat-missions.js';
import { logbookEntries } from '../../src/lib/db/schema/logbook-entries.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { spawnSlots } from '../../src/lib/db/schema/spawn-slots.js';
import { stationResources } from '../../src/lib/db/schema/station-resources.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import { users } from '../../src/lib/db/schema/users.js';
import { worldMissions } from '../../src/lib/db/schema/world-missions.js';
import { applyStationAction } from '../../src/services/admin/station-actions.js';
import { registerUser } from '../../src/services/auth/index.js';
import { createAsteroidAssignment } from '../../src/services/mining/index.js';
import {
  getStationStorageCapacity,
  getUserScannerCoverages,
} from '../../src/services/station/index.js';
import { settleTripArrival } from '../../src/services/transport/trip-arrivals.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  setTestResources,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

const PASSWORD = 'correct-password';
const MINER = 'mole';
const HOUR = 3_600_000;
let app: Awaited<ReturnType<typeof buildTestApp>>;
let adminId = '';
const userIds: string[] = [];
const sectorIds: string[] = [];

const addAdmin = async () => {
  const name = `admin-${randomUUID()}`;
  const admin = await registerUser(name, `${name}@example.test`, PASSWORD);
  userIds.push(admin.id);
  await getDb().update(users).set({ role: 'admin' }).where(eq(users.id, admin.id));
  adminId = admin.id;
};

before(async () => {
  await runMigrations();
  await initDb();
  app = await buildTestApp();
  await app.ready();
  await addAdmin();
});
after(async () => {
  await deleteTestData({ userIds, sectorIds });
  await app.close();
  await closeDb();
});

const addUser = async (role: 'player' | 'bot' = 'player') => {
  const user = await createTestUser({ role });
  userIds.push(user.id);
  return user.id;
};
/** A sector with one slot at its own far-away place. */
const addSlot = async () => {
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const [slot] = await getDb()
    .insert(spawnSlots)
    .values({
      sectorId: sector.id,
      slotIndex: 0,
      x: (sector.sectorX % 100_000) * 1_000 + 123,
      y: 4_567,
    })
    .returning();
  return { sector, slot: slot! };
};
/** A station on a slot of its own sector. */
const settle = async (userId: string) => {
  const { sector, slot } = await addSlot();
  const station = await createTestStation({
    userId,
    sectorId: sector.id,
    x: slot.x,
    y: slot.y,
  });
  await getDb().update(spawnSlots).set({ stationId: station.id }).where(eq(spawnSlots.id, slot.id));
  return { sector, slot, station };
};

const act = (stationId: string, body: object) =>
  app.inject({
    method: 'POST',
    url: `/api/admin/stations/${stationId}/actions`,
    headers: authHeaders(app, adminId),
    payload: body,
  });
const rename = (stationId: string, name: string) =>
  act(stationId, { action: 'rename_station', name });
const move = (stationId: string, slotId: string) =>
  act(stationId, { action: 'move_station', slotId });
const messageOf = (response: Awaited<ReturnType<typeof act>>) =>
  response.json<ErrorResponse>().error.message;
const get = async <T>(url: string, userId = adminId) => {
  const response = await app.inject({ url: `/api${url}`, headers: authHeaders(app, userId) });
  assert.equal(response.statusCode, 200, response.body);
  return response.json<T>();
};
const targetsOf = (stationId: string) =>
  get<AdminMoveTargets>(`/admin/stations/${stationId}/move-targets`);
const logOf = async (userId: string) =>
  (await get<AdminPlayerAccount>(`/admin/players/${userId}/account`)).actions;

const stationRow = async (id: string) =>
  (await getDb().select().from(stations).where(eq(stations.id, id)))[0]!;
const slotRow = async (id: string) =>
  (await getDb().select().from(spawnSlots).where(eq(spawnSlots.id, id)))[0]!;
const fleetRow = async (stationId: string, key: string) =>
  (
    await getDb()
      .select()
      .from(stationSpacecrafts)
      .where(eq(stationSpacecrafts.stationId, stationId))
  ).find((row) => row.spacecraftKey === key)!;
const carbonOf = async (stationId: string) =>
  (
    await getDb().select().from(stationResources).where(eq(stationResources.stationId, stationId))
  ).find((row) => row.resourceKey === 'carbon')?.amount ?? 0;
/** Exactly this many ships of the type, all docked. */
const setShips = async (stationId: string, spacecraftKey: string, amount: number) => {
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId, spacecraftKey, amount, lockedAmount: 0 })
    .onConflictDoUpdate({
      target: [stationSpacecrafts.stationId, stationSpacecrafts.spacecraftKey],
      set: { amount, lockedAmount: 0 },
    });
};
const addAsteroid = async (sectorId: string, x: number, y: number, carbon: number) => {
  const [asteroid] = await getDb()
    .insert(asteroids)
    .values({
      x,
      y,
      chunkX: Math.floor(x / 1_000),
      chunkY: Math.floor(y / 1_000),
      size: 'small',
      sectorId,
    })
    .returning();
  await getDb().insert(asteroidVeins).values({
    asteroidId: asteroid!.id,
    veinType: 'primary',
    resourceKey: 'carbon',
    remainingAmount: carbon,
    initialAmount: carbon,
  });
  return asteroid!.id;
};
const tripsOf = async (stationId: string) =>
  (
    await getDb()
      .select({ trip: spacecraftTrips })
      .from(spacecraftTrips)
      .innerJoin(stationSpacecrafts, eq(stationSpacecrafts.id, spacecraftTrips.stationSpacecraftId))
      .where(eq(stationSpacecrafts.stationId, stationId))
  ).map((row) => row.trip);

test('a new station name shows everywhere, and both logs tell about it', async () => {
  const userId = await addUser();
  const { station } = await settle(userId);
  const long = 'x'.repeat(128);
  for (const name of ['  ', 'x'.repeat(129), 'null\0byte']) {
    assert.equal((await rename(station.id, name)).statusCode, 400);
  }
  assert.equal((await rename(station.id, station.name)).statusCode, 400);
  assert.deepEqual(await logOf(userId), []);

  assert.equal((await rename(station.id, ` ${long} `)).statusCode, 204);
  assert.equal((await rename(station.id, 'Fine')).statusCode, 204);
  assert.deepEqual(
    (await logOf(userId)).map((entry) => [entry.action, entry.station, entry.previousName]),
    [
      ['rename_station', 'Fine', long],
      ['rename_station', 'Fine', station.name],
    ]
  );
  const [entry] = await get<LogbookEntry[]>('/me/logbook', userId);
  assert.equal(entry?.type, 'station_changed_by_operator');
  assert.equal(entry.stationId, station.id);
  assert.match(entry.summary, /^The operator renamed a station to Fine/);

  const { station: second } = await settle(userId);
  assert.equal((await rename(station.id, 'Renamed again')).statusCode, 204);
  assert.deepEqual(
    (await get<{ id: string }[]>('/stations', userId)).map(({ id }) => id),
    [station.id, second.id],
    'a change does not reorder the stations of the player'
  );
});

test('stations of bots and of the admin can be changed, destroyed and unknown ones cannot', async () => {
  for (const userId of [await addUser('bot'), adminId]) {
    const { station } = await settle(userId);
    const { slot } = await addSlot();
    assert.equal((await rename(station.id, 'Renamed')).statusCode, 204);
    assert.equal((await move(station.id, slot.id)).statusCode, 204);
    assert.equal((await stationRow(station.id)).x, slot.x);
  }
  assert.deepEqual(
    (await logOf(adminId)).map((entry) => entry.action),
    ['move_station', 'rename_station']
  );
  const { station } = await settle(await addUser());
  await getDb()
    .update(stations)
    .set({ destroyedAt: new Date() })
    .where(eq(stations.id, station.id));
  for (const id of [station.id, randomUUID()]) {
    assert.equal((await rename(id, 'Renamed')).statusCode, 404);
  }
});

test('the whole log shows actions on bots as well, newest first and in pages', async () => {
  const botId = await addUser('bot');
  const { station } = await settle(botId);
  const before = await get<AdminActionPage>('/admin/actions?limit=1');
  assert.equal((await rename(station.id, 'First')).statusCode, 204);
  assert.equal((await rename(station.id, 'Second')).statusCode, 204);

  const newest = await get<AdminActionPage>('/admin/actions?limit=2');
  assert.equal(newest.total, before.total + 2);
  assert.deepEqual(
    newest.actions.map((entry) => [entry.player?.id, entry.player?.role, entry.previousName]),
    [
      [botId, 'bot', 'First'],
      [botId, 'bot', station.name],
    ]
  );
  const second = await get<AdminActionPage>('/admin/actions?limit=1&offset=1');
  assert.deepEqual(second.actions, newest.actions.slice(1));
});

const give = (stationId: string, resources: object, ships: object[] = []) =>
  act(stationId, { action: 'grant', grant: { resources, ships } });

test('a grant arrives once in storage, fleet, logbook and log', async () => {
  for (const userId of [await addUser(), await addUser('bot'), adminId]) {
    const { station } = await settle(userId);
    await setTestResources(station.id, { carbon: 10 });
    await setShips(station.id, MINER, 1);
    const granted = { resources: { carbon: 50 }, ships: [{ spacecraftKey: MINER, amount: 2 }] };
    assert.equal((await give(station.id, granted.resources, granted.ships)).statusCode, 204);
    assert.equal(await carbonOf(station.id), 60);
    const fleet = await fleetRow(station.id, MINER);
    assert.deepEqual([fleet.amount, fleet.lockedAmount], [3, 0]);
    const [log] = await getDb()
      .select()
      .from(adminActions)
      .where(eq(adminActions.stationId, station.id));
    assert.deepEqual([log?.action, log?.granted], ['grant', granted]);
    const [entry] = await get<LogbookEntry[]>('/me/logbook', userId);
    assert.equal(entry?.type, 'operator_grant');
    assert.deepEqual(entry.data, granted);
    assert.match(entry.summary, /^The operator gave you .*50.*Carbon.*, 2× Mole at /i);
  }
});

test('a grant that does not fit, or gives nothing real, changes nothing', async () => {
  const userId = await addUser();
  const { station } = await settle(userId);
  await setTestResources(station.id, { carbon: 10 });
  await setShips(station.id, MINER, 1);
  const tooMany = 1_000_000;
  for (const [resources, ships, message] of [
    [{ titanium: 1, carbon: tooMany }, [], /room for only [\d,]+ more Carbon/],
    [{ carbon: 5 }, [{ spacecraftKey: MINER, amount: tooMany }], /room in the Dock/],
    [{ carbon: 5 }, [{ spacecraftKey: 'merlin', amount: tooMany }], /room in the Hangar/],
    [{ carbon: 5 }, [{ spacecraftKey: 'voyager', amount: 1 }], /no such ship/],
    [{}, [], null],
    [{ carbon: -5 }, [], null],
    [{ carbon: 1.5 }, [], null],
    [{ gold: 5 }, [], null],
  ] as const) {
    const response = await give(station.id, resources, [...ships]);
    assert.equal(response.statusCode, 400, response.body);
    if (message) assert.match(messageOf(response), message);
  }
  assert.equal(await carbonOf(station.id), 10);
  assert.equal((await fleetRow(station.id, MINER)).amount, 1);
  assert.deepEqual(await logOf(userId), []);
  assert.deepEqual(await get<LogbookEntry[]>('/me/logbook', userId), []);
});

test('two grants at the same moment stay within the storage', async () => {
  const userId = await addUser();
  const { station } = await settle(userId);
  const capacity = await getStationStorageCapacity(station.id);
  await setTestResources(station.id, { carbon: 0 });
  const amount = Math.floor(capacity * 0.6);
  const results = await Promise.all([1, 2].map(() => give(station.id, { carbon: amount })));
  assert.deepEqual(results.map(({ statusCode }) => statusCode).sort(), [204, 400]);
  assert.equal(await carbonOf(station.id), amount);
  const log = await logOf(userId);
  assert.deepEqual(
    log.map(({ granted }) => granted),
    [{ resources: { carbon: amount }, ships: [] }]
  );
});

test('a move takes position, sector, chunk, slot and scanner along', async () => {
  const userId = await addUser();
  const home = await settle(userId);
  const target = await addSlot();
  assert.ok((await targetsOf(home.station.id)).slots.some(({ id }) => id === target.slot.id));
  assert.equal((await move(home.station.id, target.slot.id)).statusCode, 204);

  const { x, y } = target.slot;
  const row = await stationRow(home.station.id);
  assert.deepEqual(
    [row.x, row.y, row.sectorId, row.chunkX, row.chunkY],
    [x, y, target.sector.id, Math.floor(x / 1_000), Math.floor(y / 1_000)]
  );
  assert.equal((await slotRow(home.slot.id)).stationId, null);
  assert.equal((await slotRow(target.slot.id)).stationId, home.station.id);
  const coverages = await getUserScannerCoverages(userId);
  assert.deepEqual(
    coverages.map((circle) => [circle.x, circle.y]),
    [[x, y]]
  );
  const [log] = await logOf(userId);
  assert.deepEqual(log?.previousPosition, { x: home.slot.x, y: home.slot.y });
  const [entry] = await getDb()
    .select()
    .from(logbookEntries)
    .where(eq(logbookEntries.userId, userId));
  assert.deepEqual(entry?.data, {
    change: 'moved',
    name: home.station.name,
    previousName: null,
    sector: { x: target.sector.sectorX, y: target.sector.sectorY },
  });
});

test('mining ends with the ships docked and every load stored once', async () => {
  const userId = await addUser();
  const home = await settle(userId);
  const target = await addSlot();
  const stationId = home.station.id;
  await setShips(stationId, MINER, 3);
  await setTestResources(stationId, { carbon: 10 });
  const near = (offset: number, carbon: number) =>
    addAsteroid(home.sector.id, home.slot.x + offset, home.slot.y, carbon);
  // One group flies out, one works at an asteroid it has just emptied.
  const [rich, poor] = [await near(300, 100_000), await near(400, 7)];
  const assign = (asteroidId: string, assignedAmount: number) =>
    createAsteroidAssignment({
      userId,
      asteroidId,
      stationId,
      spacecraftKey: MINER,
      assignedAmount,
    });
  await assign(rich, 2);
  const { id: working } = await assign(poor, 1);
  const out = (await tripsOf(stationId)).find((trip) => trip.assignmentId === working)!;
  await settleTripArrival(out);
  assert.equal((await fleetRow(stationId, MINER)).lockedAmount, 3);
  assert.equal((await targetsOf(stationId)).miningGroups, 2);

  assert.equal((await move(stationId, target.slot.id)).statusCode, 204);
  const fleet = await fleetRow(stationId, MINER);
  assert.deepEqual([fleet.amount, fleet.lockedAmount], [3, 0]);
  assert.equal(await carbonOf(stationId), 17);
  const trips = await tripsOf(stationId);
  assert.deepEqual(
    trips.filter((trip) => trip.status === 'traveling'),
    []
  );
  const left = await getDb()
    .select()
    .from(asteroidAssignments)
    .where(eq(asteroidAssignments.stationId, stationId));
  assert.deepEqual(left, []);
  const standing = await getDb()
    .select({ id: asteroids.id })
    .from(asteroids)
    .where(eq(asteroids.sectorId, home.sector.id));
  assert.deepEqual(standing, [{ id: rich }], 'the emptied asteroid is gone');

  // The tick may still hold what it read before the move.
  for (const trip of trips) await settleTripArrival(trip);
  assert.equal(await carbonOf(stationId), 17);
});

test('a move and a landing at the same moment store the load once', async () => {
  for (let round = 0; round < 6; round += 1) {
    const userId = await addUser();
    const home = await settle(userId);
    const target = await addSlot();
    const stationId = home.station.id;
    await setShips(stationId, MINER, 1);
    await setTestResources(stationId, { carbon: 0 });
    const asteroidId = await addAsteroid(home.sector.id, home.slot.x + 300, home.slot.y, 9);
    await createAsteroidAssignment({
      userId,
      asteroidId,
      stationId,
      spacecraftKey: MINER,
      assignedAmount: 1,
    });
    const [out] = await tripsOf(stationId);
    await settleTripArrival(out!);
    const back = (await tripsOf(stationId)).find((trip) => trip.purpose === 'mining_return')!;
    await Promise.all([
      settleTripArrival(back),
      applyStationAction(adminId, stationId, {
        action: 'move_station',
        slotId: target.slot.id,
      }),
    ]);
    assert.equal(await carbonOf(stationId), 9);
    const fleet = await fleetRow(stationId, MINER);
    assert.deepEqual([fleet.amount, fleet.lockedAmount], [1, 0]);
    assert.equal((await stationRow(stationId)).x, target.slot.x);
  }
});

test('a transport lands on time at the new place and flies home from there', async () => {
  const userId = await addUser();
  const [home, goal] = [await settle(userId), await settle(userId)];
  const target = await addSlot();
  await setShips(home.station.id, 'courier', 1);
  await setTestResources(goal.station.id, { carbon: 0 });
  const ship = await fleetRow(home.station.id, 'courier');
  await getDb()
    .update(stationSpacecrafts)
    .set({ lockedAmount: 1 })
    .where(eq(stationSpacecrafts.id, ship.id));
  const now = Date.now();
  const [trip] = await getDb()
    .insert(spacecraftTrips)
    .values({
      stationSpacecraftId: ship.id,
      groupSize: 1,
      fromType: 'station',
      fromId: home.station.id,
      fromX: home.slot.x,
      fromY: home.slot.y,
      toType: 'station',
      toId: goal.station.id,
      toX: goal.slot.x,
      toY: goal.slot.y,
      departedAt: new Date(now - HOUR),
      arrivesAt: new Date(now + HOUR),
      purpose: 'transport',
      cargoManifest: { carbon: 25 },
    })
    .returning();
  assert.equal((await move(goal.station.id, target.slot.id)).statusCode, 204);
  const [same] = await tripsOf(home.station.id);
  assert.deepEqual([same?.status, same?.arrivesAt], ['traveling', trip!.arrivesAt]);
  await settleTripArrival(trip!);
  assert.equal(await carbonOf(goal.station.id), 25);
  const back = (await tripsOf(home.station.id)).find(({ status }) => status === 'traveling');
  assert.equal(back?.purpose, 'transport_return');
  assert.equal(back.toX, home.slot.x);
});

test('an attack on or from a station blocks its move until it is over', async () => {
  const [attacker, defender] = [await settle(await addUser()), await settle(await addUser())];
  const target = await addSlot();
  await setShips(attacker.station.id, 'merlin', 1);
  const ship = await fleetRow(attacker.station.id, 'merlin');
  const arrivesAt = new Date(Date.now() + HOUR);
  const leg = {
    stationSpacecraftId: ship.id,
    groupSize: 1,
    fromType: 'station' as const,
    fromId: attacker.station.id,
    toType: 'station' as const,
    toId: defender.station.id,
    departedAt: new Date(),
  };
  const [out, back] = await getDb()
    .insert(spacecraftTrips)
    .values([
      { ...leg, arrivesAt, purpose: 'combat' },
      { ...leg, arrivesAt: new Date(arrivesAt.getTime() + HOUR), purpose: 'combat_return' },
    ])
    .returning();
  const [mission] = await getDb()
    .insert(combatMissions)
    .values({
      userId: attacker.station.userId,
      attackerStationId: attacker.station.id,
      defenderStationId: defender.station.id,
      outboundTripId: out!.id,
      attackerFleet: { merlin: 1 },
      attackerAmount: 1,
    })
    .returning();
  const blocked = async (stationId: string) => {
    const response = await move(stationId, target.slot.id);
    assert.equal(response.statusCode, 400);
    assert.match(messageOf(response), /attack/);
    return (await targetsOf(stationId)).blockedUntil;
  };
  assert.equal(await blocked(attacker.station.id), arrivesAt.toISOString());
  assert.equal(await blocked(defender.station.id), arrivesAt.toISOString());

  // After the battle only the fleet's home still waits, for its return.
  const setMission = (values: Partial<typeof combatMissions.$inferInsert>) =>
    getDb().update(combatMissions).set(values).where(eq(combatMissions.id, mission!.id));
  await setMission({ status: 'returning', returnTripId: back!.id });
  assert.equal(await blocked(attacker.station.id), back!.arrivesAt.toISOString());
  assert.equal((await move(defender.station.id, target.slot.id)).statusCode, 204);
  await setMission({ status: 'resolved' });
  assert.equal((await targetsOf(attacker.station.id)).blockedUntil, null);
});

test('only a free slot in a sector without another station or settler of the owner will do', async () => {
  const userId = await addUser();
  const [home, colony, stranger] = [
    await settle(userId),
    await settle(userId),
    await settle(await addUser()),
  ];
  const [reserved, settling] = [await addSlot(), await addSlot()];
  const secondSlot = async (sectorId: string) =>
    (
      await getDb().insert(spawnSlots).values({ sectorId, slotIndex: 1, x: 99, y: 99 }).returning()
    )[0]!;
  const [besideHome, besideColony, besideSettler] = [
    await secondSlot(home.sector.id),
    await secondSlot(colony.sector.id),
    await secondSlot(settling.sector.id),
  ];
  const sendSettler = (owner: typeof home, target: typeof reserved) =>
    getDb()
      .insert(worldMissions)
      .values({
        userId: owner.station.userId,
        originStationId: owner.station.id,
        spacecraftKey: 'settler',
        missionType: 'colonization',
        targetSectorX: target.sector.sectorX,
        targetSectorY: target.sector.sectorY,
        targetSlotId: target.slot.id,
        departedAt: new Date(),
        arrivesAt: new Date(Date.now() + HOUR),
      });
  await sendSettler(stranger, reserved);
  await sendSettler(home, settling);

  const offered = new Set((await targetsOf(home.station.id)).slots.map(({ id }) => id));
  for (const [slotId, status] of [
    [stranger.slot.id, 409],
    [reserved.slot.id, 409],
    [home.slot.id, 409],
    [randomUUID(), 409],
    [besideColony.id, 400],
    [besideSettler.id, 400],
  ] as const) {
    assert.ok(!offered.has(slotId));
    assert.equal((await move(home.station.id, slotId)).statusCode, status);
  }
  const row = await stationRow(home.station.id);
  assert.deepEqual([row.x, row.y], [home.slot.x, home.slot.y]);
  assert.deepEqual(await logOf(userId), []);
  assert.ok(offered.has(besideHome.id));
  assert.equal((await move(home.station.id, besideHome.id)).statusCode, 204);
});

test('two stations moving to one slot at the same moment: one gets it', async () => {
  const homes = [await settle(await addUser()), await settle(await addUser())];
  const target = await addSlot();
  const results = await Promise.allSettled(
    homes.map(({ station }) =>
      applyStationAction(adminId, station.id, {
        action: 'move_station',
        slotId: target.slot.id,
      })
    )
  );
  const failed = results.filter((result) => result.status === 'rejected');
  assert.deepEqual(
    failed.map(({ reason }) => reason.code),
    [ErrorCode.ALREADY_EXISTS]
  );
  const owner = (await slotRow(target.slot.id)).stationId;
  const loser = homes.find(({ station }) => station.id !== owner)!;
  assert.equal((await slotRow(loser.slot.id)).stationId, loser.station.id);
});

test('without its log entry a station stays as it was', async () => {
  const userId = await addUser();
  const { station } = await settle(userId);
  // No such admin, so the entry breaks its foreign key.
  await assert.rejects(
    applyStationAction(randomUUID(), station.id, {
      action: 'rename_station',
      name: 'Other',
    })
  );
  assert.equal((await stationRow(station.id)).name, station.name);
  const logged = await getDb()
    .select()
    .from(adminActions)
    .where(eq(adminActions.stationId, station.id));
  assert.deepEqual(logged, []);
  const told = await getDb().select().from(logbookEntries).where(eq(logbookEntries.userId, userId));
  assert.deepEqual(told, []);
});
