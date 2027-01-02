import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { and, eq, inArray, isNull, like } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { createRealtimeExecutionContext } from '../../src/lib/game-execution-context.js';
import { asteroids } from '../../src/lib/db/schema/asteroids.js';
import { botControllers } from '../../src/lib/db/schema/bot-controllers.js';
import { botSettings } from '../../src/lib/db/schema/bot-settings.js';
import { sectors } from '../../src/lib/db/schema/sectors.js';
import { spawnSlots } from '../../src/lib/db/schema/spawn-slots.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import { users } from '../../src/lib/db/schema/users.js';
import { WORLD_CONFIG, worldSeed } from '../../src/lib/world-config.js';
import { runBotDecisionTick } from '../../src/services/bot/bot.js';
import { BOT_REACH } from '../../src/services/bot/placement.js';
import {
  botUsername,
  runBotArrivalTick,
  seedBotsForNewPlayer,
} from '../../src/services/bot/provision.js';
import { ensureSector, openSectorNearCenter } from '../../src/services/map/sector.js';
import { createStation } from '../../src/services/station/station.js';
import { createTestStation, createTestUser, deleteTestData } from '../helpers/fixtures.js';

const sectorIds: string[] = [];
const userIds: string[] = [];

const newPlayer = async () => {
  const user = await createTestUser();
  userIds.push(user.id);
  return user.id;
};
const newSector = async (sectorX: number, sectorY: number) => {
  const id = await getDb().transaction((tx) => ensureSector(tx, sectorX, sectorY));
  sectorIds.push(id);
  return id;
};
const slotsOf = (sectorId: string) =>
  getDb().select().from(spawnSlots).where(eq(spawnSlots.sectorId, sectorId));
const botStationsIn = (sectorId: string) =>
  getDb()
    .select({ id: stations.id, userId: stations.userId, x: stations.x, y: stations.y })
    .from(stations)
    .innerJoin(users, eq(stations.userId, users.id))
    .where(and(eq(stations.sectorId, sectorId), eq(users.role, 'bot')));
const strengthsOf = async (botIds: string[]) =>
  (
    await getDb()
      .select({ strength: botControllers.strength })
      .from(botControllers)
      .where(inArray(botControllers.userId, botIds))
  ).map((row) => row.strength);
/** Destroys a station and frees its slot. */
const destroy = async (stationId: string) => {
  await getDb().update(stations).set({ destroyedAt: new Date() }).where(eq(stations.id, stationId));
  await getDb()
    .update(spawnSlots)
    .set({ stationId: null })
    .where(eq(spawnSlots.stationId, stationId));
};
/** Puts a placeholder station on each slot; a slot holds one station. */
const occupy = async (slots: { id: string; sectorId: string }[]) => {
  const ownerId = await newPlayer();
  for (const slot of slots) {
    const placeholder = await createTestStation({ userId: ownerId, sectorId: slot.sectorId });
    await getDb()
      .update(spawnSlots)
      .set({ stationId: placeholder.id })
      .where(eq(spawnSlots.id, slot.id));
  }
};
/** Occupies the sector's free slots, leaving `keep` of them free. */
const fillSlots = async (sectorId: string, keep: number) =>
  occupy((await slotsOf(sectorId)).filter((slot) => !slot.stationId).slice(keep));

before(async () => {
  await runMigrations();
  await initDb();
});

after(async () => {
  // Bots seeded into the test sectors belong to this test, so their owners go too.
  const owners = await getDb()
    .select({ userId: stations.userId })
    .from(stations)
    .where(inArray(stations.sectorId, sectorIds));
  await deleteTestData({
    userIds: [...new Set([...userIds, ...owners.map((owner) => owner.userId)])],
    sectorIds,
  });
  await closeDb();
});

test('every new sector gets 6 to 8 free slots clear of its asteroids', async () => {
  const sectorId = await newSector(420, 420);
  const slots = await slotsOf(sectorId);
  const rocks = await getDb().select().from(asteroids).where(eq(asteroids.sectorId, sectorId));
  const { MIN, MAX } = WORLD_CONFIG.SECTOR.SLOTS;
  const clearance = WORLD_CONFIG.STARTER_POCKET.MAX_DIST + WORLD_CONFIG.ASTEROID_MIN_DISTANCE;

  assert.ok(slots.length >= MIN && slots.length <= MAX, `${slots.length} slots`);
  assert.ok(slots.every((slot) => slot.stationId === null));
  for (const slot of slots) {
    for (const rock of rocks) assert.ok(Math.hypot(rock.x - slot.x, rock.y - slot.y) >= clearance);
  }
});

test('a new player brings two bots into reach, once, and a lost bot stays lost', async () => {
  const sectorId = await newSector(422, 420);
  const playerId = await newPlayer();
  const pocketBefore = (
    await getDb().select().from(asteroids).where(eq(asteroids.sectorId, sectorId))
  ).length;
  const station = await createStation(playerId, { name: 'World Test', sectorId });
  const pocketAfter = (
    await getDb().select().from(asteroids).where(eq(asteroids.sectorId, sectorId))
  ).length;
  assert.equal(pocketAfter - pocketBefore, 5);

  await Promise.all([
    seedBotsForNewPlayer(playerId, station),
    seedBotsForNewPlayer(playerId, station),
  ]);
  const bots = await botStationsIn(sectorId);
  assert.equal(bots.length, 2);
  for (const bot of bots) {
    assert.ok(Math.hypot(bot.x - station.x, bot.y - station.y) <= BOT_REACH);
  }
  const strengths = await strengthsOf(bots.map((bot) => bot.userId));
  assert.ok(strengths.includes('weak') && !strengths.includes('strong'), strengths.join());

  // A destroyed bot station frees its slot but must not come back on the next provisioning.
  await destroy(bots[0]!.id);
  await seedBotsForNewPlayer(playerId, station);
  assert.equal((await botStationsIn(sectorId)).length, 2);
});

test('a bot whose callsign a player already took picks the next one', async () => {
  const sectorId = await newSector(422, 424);
  const playerId = await newPlayer();
  const botKey = `orion-bot-${playerId.replaceAll('-', '').slice(0, 24)}-1`;
  const taken = botUsername(worldSeed(), botKey, 0);
  const squatter = await createTestUser({ username: taken.toUpperCase() });
  userIds.push(squatter.id);
  const station = await createStation(playerId, { name: 'Callsign Test', sectorId });

  await seedBotsForNewPlayer(playerId, station);
  const names = await getDb()
    .select({ username: users.username })
    .from(users)
    .innerJoin(stations, eq(stations.userId, users.id))
    .where(and(eq(stations.sectorId, sectorId), eq(users.role, 'bot')));
  assert.equal(names.length, 2);
  assert.ok(names.some((row) => row.username === botUsername(worldSeed(), botKey, 1)));
  assert.match(names[0]!.username, /^[A-Z][a-z]+-\d{2}$/);
});

test('bots leave two slots of a sector free and never open a new one', async () => {
  const sectorId = await newSector(424, 420);
  const sectorsBefore = (await getDb().select({ id: sectors.id }).from(sectors)).length;

  // The player takes one of four, so one bot fits.
  const first = await newPlayer();
  await fillSlots(sectorId, 4);
  await seedBotsForNewPlayer(first, await createStation(first, { name: 'Last But Two', sectorId }));
  assert.equal((await botStationsIn(sectorId)).length, 1);

  const late = await newPlayer();
  await seedBotsForNewPlayer(late, await createStation(late, { name: 'Last', sectorId }));
  assert.equal((await botStationsIn(sectorId)).length, 1, 'no slot for bots left');
  assert.equal((await getDb().select({ id: sectors.id }).from(sectors)).length, sectorsBefore);
});

test('a due arrival settles one bot, however many ticks look', async () => {
  const db = getDb();
  const sectorId = await newSector(430, 420);
  const at = (hours: number) =>
    createRealtimeExecutionContext(new Date(Date.parse('2100-01-01') + hours * 3_600_000));
  await db.update(botSettings).set({ enabled: true, nextArrivalAt: null, maxBots: 500 });

  assert.equal(await runBotArrivalTick(at(0)), false, 'the first look only sets the time');
  assert.equal(await runBotArrivalTick(at(11)), false);
  // A long time offline brings one bot as well, and the next one an interval later.
  const ticks = await Promise.all([1, 2, 3].map(() => runBotArrivalTick(at(100))));
  assert.deepEqual(ticks.filter(Boolean), [true]);
  assert.equal(await runBotArrivalTick(at(111)), false);
  const arrived = await db
    .select({ id: users.id })
    .from(users)
    .where(like(users.email, 'orion-arrival-%'));
  userIds.push(...arrived.map((bot) => bot.id));
  assert.equal(arrived.length, 1);

  await db.update(botSettings).set({ maxBots: 0 });
  assert.equal(await runBotArrivalTick(at(112)), false, 'the limit is reached');
  await db.update(botSettings).set({ enabled: false, maxBots: 100 });
  assert.equal(await runBotArrivalTick(at(200)), false, 'switched off');
  assert.ok((await slotsOf(sectorId)).filter((slot) => !slot.stationId).length >= 2);
});

test('a bot that lost everything leaves the game', async () => {
  const db = getDb();
  const sectorId = await newSector(432, 420);
  const bot = await createTestUser({ role: 'bot', createdAt: new Date(0) });
  userIds.push(bot.id);
  await db.insert(botControllers).values({ userId: bot.id, nextDecisionAt: new Date(0) });
  const home = await createTestStation({ userId: bot.id, sectorId });
  const controllers = () =>
    db.select().from(botControllers).where(eq(botControllers.userId, bot.id));

  await destroy(home.id);
  await runBotDecisionTick(new Date(1_000 * 3_600_000));
  assert.equal((await controllers()).length, 0);
});

test('a restart after losing every station brings no bots', async () => {
  const sectorId = await newSector(426, 420);
  const playerId = await newPlayer();
  const first = await createStation(playerId, { name: 'First', sectorId });
  await getDb().update(stations).set({ destroyedAt: new Date() }).where(eq(stations.id, first.id));
  await getDb()
    .update(spawnSlots)
    .set({ stationId: null })
    .where(eq(spawnSlots.stationId, first.id));
  const restart = await createStation(playerId, { name: 'Again', sectorId });
  await seedBotsForNewPlayer(playerId, restart);
  assert.equal((await botStationsIn(sectorId)).length, 0);
});

test('two new players founding on the same slot: one wins, one gets a conflict', async () => {
  const sectorId = await newSector(428, 420);
  const [slot] = await slotsOf(sectorId);
  const [left, right] = [await newPlayer(), await newPlayer()];
  const results = await Promise.allSettled([
    createStation(left, { name: 'Left', slotId: slot!.id }),
    createStation(right, { name: 'Right', slotId: slot!.id }),
  ]);

  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  const rejected = results.find((result) => result.status === 'rejected');
  assert.match(String(rejected?.reason), /just taken/);
  const founded = await getDb().select().from(stations).where(eq(stations.sectorId, sectorId));
  assert.equal(founded.length, 1);
  assert.equal(founded[0]!.x, slot!.x);
  const rocks = await getDb().select().from(asteroids).where(eq(asteroids.sectorId, sectorId));
  const pocket = rocks.filter(
    (rock) => Math.hypot(rock.x - slot!.x, rock.y - slot!.y) <= WORLD_CONFIG.STARTER_POCKET.MAX_DIST
  );
  assert.equal(pocket.length, 5, 'exactly one starter pocket');
});

test('a reused slot keeps one starter pocket and refills only mined-out rocks', async () => {
  const sectorId = await newSector(432, 420);
  const [slot] = await slotsOf(sectorId);
  const pocketRocks = async () =>
    (await getDb().select().from(asteroids).where(eq(asteroids.sectorId, sectorId))).filter(
      (rock) =>
        Math.hypot(rock.x - slot!.x, rock.y - slot!.y) <= WORLD_CONFIG.STARTER_POCKET.MAX_DIST
    );
  const first = await createStation(await newPlayer(), { name: 'First', slotId: slot!.id });
  const [mined] = await pocketRocks();
  await getDb().delete(asteroids).where(eq(asteroids.id, mined!.id));
  await getDb()
    .update(spawnSlots)
    .set({ stationId: null })
    .where(eq(spawnSlots.stationId, first.id));

  await createStation(await newPlayer(), { name: 'Second', slotId: slot!.id });

  const rocks = await pocketRocks();
  assert.equal(rocks.length, 5);
  assert.equal(new Set(rocks.map((rock) => `${rock.x}:${rock.y}`)).size, 5);
});

test('a player without a free slot anywhere opens a sector next to the known world', async () => {
  const known = await getDb().select().from(sectors);
  const free = await getDb().select().from(spawnSlots).where(isNull(spawnSlots.stationId));
  await occupy(free);
  try {
    const station = await createStation(await newPlayer(), { name: 'Pioneer' });
    sectorIds.push(station.sectorId);
    const [opened] = await getDb().select().from(sectors).where(eq(sectors.id, station.sectorId));
    assert.ok(!known.some((sector) => sector.id === opened!.id), 'a new sector');
    assert.ok(
      known.some(
        (sector) =>
          Math.abs(sector.sectorX - opened!.sectorX) +
            Math.abs(sector.sectorY - opened!.sectorY) ===
          1
      ),
      'it borders a known sector'
    );
    assert.ok((await slotsOf(opened!.id)).length >= WORLD_CONFIG.SECTOR.SLOTS.MIN);
  } finally {
    await getDb()
      .update(spawnSlots)
      .set({ stationId: null })
      .where(
        inArray(
          spawnSlots.id,
          free.map((slot) => slot.id)
        )
      );
  }
});

test('the opened sector is the unknown neighbor nearest the world center', async () => {
  const known = await getDb().select().from(sectors);
  const ring = (x: number, y: number) => Math.max(Math.abs(x), Math.abs(y));
  const knownKeys = new Set(known.map((sector) => `${sector.sectorX},${sector.sectorY}`));
  const best = Math.min(
    ...known.flatMap((sector) =>
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]
        .map(([dx, dy]) => [sector.sectorX + dx!, sector.sectorY + dy!] as const)
        .filter(([x, y]) => !knownKeys.has(`${x},${y}`))
        .map(([x, y]) => ring(x, y))
    )
  );
  const openedId = await getDb().transaction((tx) => openSectorNearCenter(tx));
  sectorIds.push(openedId);
  const [opened] = await getDb().select().from(sectors).where(eq(sectors.id, openedId));
  assert.equal(ring(opened!.sectorX, opened!.sectorY), best);
});
