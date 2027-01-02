import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { and, asc, eq } from 'drizzle-orm';
import {
  applyBuildingCostDiscount,
  calculateBuildingBuildTime,
  calculateBuildingUpgradeCost,
  calculateStorageCapacity,
  integrityWaveDamage,
  levelToughness,
} from '@orions-frontier/game-config';
import type { BombTarget, BuildingKey, ResourceKey } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import {
  asteroidAssignments,
  asteroids,
  asteroidVeins,
} from '../../src/lib/db/schema/asteroids.js';
import { combatMissions } from '../../src/lib/db/schema/combat-missions.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { stationResources } from '../../src/lib/db/schema/station-resources.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import { transportRoutes } from '../../src/lib/db/schema/transport-routes.js';
import {
  getAttackForecast,
  getUserCombatReport,
  startAttack,
} from '../../src/services/combat/combat.js';
import { getLogbook } from '../../src/services/logbook/index.js';
import { createAsteroidAssignment } from '../../src/services/mining/assignment.js';
import { runWorldTick } from '../../src/services/simulation/simulation.js';
import {
  cancelBuildingUpgrade,
  getBuildSlots,
  getStationBuildings,
  getStationDefenseUpgrades,
  startBuildingUpgrade,
} from '../../src/services/station/index.js';
import { createTransportRoute } from '../../src/services/transport/index.js';
import { settleTripArrival } from '../../src/services/transport/trip-arrivals.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  setTestBuildingLevel,
  setTestResources,
} from '../helpers/fixtures.js';

const HOUR_MS = 3_600_000;
let attackerId = '';
let defenderId = '';
let sectorId = '';
let base = '';
let target = '';

before(async () => {
  await runMigrations();
  await initDb();
});

beforeEach(async () => {
  const createdAt = new Date(Date.now() - 48 * HOUR_MS);
  const [attacker, defender, sector] = await Promise.all([
    createTestUser({ createdAt }),
    createTestUser({ createdAt }),
    createTestSector(),
  ]);
  [attackerId, defenderId, sectorId] = [attacker.id, defender.id, sector.id];
  base = (await createTestStation({ userId: attackerId, sectorId, name: 'Base' })).id;
  target = (await createTestStation({ userId: defenderId, sectorId, name: 'Target', x: 1 })).id;
  await getDb()
    .insert(stationSpacecrafts)
    .values([
      { stationId: base, spacecraftKey: 'merlin', amount: 40 },
      { stationId: base, spacecraftKey: 'hammer', amount: 20 },
    ]);
  await setTestBuildingLevel(base, 'hangar', 12);
});

afterEach(() => deleteTestData({ userIds: [attackerId, defenderId], sectorIds: [sectorId] }));
after(closeDb);

/** A wave too strong for the seeded defense to shoot down a Hammer. */
const launch = (hammer: number, bombTarget?: BombTarget) =>
  startAttack({
    userId: attackerId,
    stationId: base,
    targetStationId: target,
    fleet: { merlin: 20, hammer },
    ...(bombTarget ? { bombTarget } : {}),
  });

async function outbound(missionId: string) {
  const [row] = await getDb()
    .select({ trip: spacecraftTrips })
    .from(combatMissions)
    .innerJoin(spacecraftTrips, eq(spacecraftTrips.id, combatMissions.outboundTripId))
    .where(eq(combatMissions.id, missionId));
  return row!.trip;
}
const land = async (missionId: string) => settleTripArrival(await outbound(missionId));

async function building(stationId: string, key: BuildingKey) {
  const found = (await getStationBuildings(stationId)).find((b) => b.definition.key === key);
  return found!;
}
const survivors = async (missionId: string) => {
  const [row] = await getDb().select().from(combatMissions).where(eq(combatMissions.id, missionId));
  return row!.attackerSurvivors?.['hammer'] ?? 0;
};
const debris = () =>
  getDb()
    .select({ id: asteroids.id, amount: asteroidVeins.remainingAmount })
    .from(asteroids)
    .innerJoin(
      asteroidVeins,
      and(eq(asteroidVeins.asteroidId, asteroids.id), eq(asteroidVeins.resourceKey, 'astatine'))
    )
    .where(and(eq(asteroids.sectorId, sectorId), eq(asteroids.kind, 'debris')));

async function stockOf(stationId: string, key: ResourceKey) {
  const [row] = await getDb()
    .select()
    .from(stationResources)
    .where(and(eq(stationResources.stationId, stationId), eq(stationResources.resourceKey, key)));
  return row!.amount;
}

test('bombers shoot levels off a building; only the defender learns which and what is left', async () => {
  await setTestBuildingLevel(target, 'dock', 10);
  await setTestResources(target, 120_000);
  await setTestBuildingLevel(target, 'warehouse', 10);
  await setTestBuildingLevel(target, 'core', 10);
  await startBuildingUpgrade(target, 'dock', defenderId, undefined, true); // 11 runs
  await startBuildingUpgrade(target, 'dock', defenderId, undefined, true); // 12 waits
  const { id } = await launch(20, 'dock');

  const incoming = await getUserCombatReport(defenderId, id);
  assert.equal(incoming.bombTarget, null, 'the target is a surprise');
  assert.equal((await getUserCombatReport(attackerId, id)).bombTarget, 'dock');

  // Through the tick, which also writes the logbook.
  await runWorldTick((await outbound(id)).arrivesAt);
  const damage = (await survivors(id)) * 10;
  let left = damage;
  let level = 10;
  while (left >= levelToughness(level)) left -= levelToughness(level--);
  assert.ok(level < 9, 'several levels at once');

  const dock = await building(target, 'dock');
  assert.deepEqual([dock.level, dock.peakLevel], [level, 10]);
  assert.ok(dock.damage > 0 && dock.damage <= left);
  assert.equal(dock.upgradeEndsAt, null);
  assert.deepEqual((await getBuildSlots(target, new Date())).queue, []);

  const own = await getUserCombatReport(defenderId, id);
  assert.deepEqual(own.buildingDamage, {
    levels: { dock: { from: 10, to: level } },
    leftover: left,
  });
  const theirs = await getUserCombatReport(attackerId, id);
  assert.deepEqual([theirs.levelsLost, theirs.buildingDamage], [10 - level, null]);

  const entry = async (userId: string) =>
    (await getLogbook(userId, { limit: 20, offset: 0 })).find((e) => e.type.startsWith('combat_'));
  assert.match(JSON.stringify(await entry(defenderId)), /"lostLevels":\{"dock"/);
  assert.doesNotMatch(JSON.stringify(await entry(attackerId)), /lostLevels|leftoverDamage/);
});

test('the lost levels come back for half the price and time, above the old peak for the full one', async () => {
  await setTestBuildingLevel(target, 'dock', 5);
  await setTestBuildingLevel(target, 'warehouse', 5);
  await getDb()
    .update(stationBuildings)
    .set({ level: 4 })
    .where(and(eq(stationBuildings.stationId, target), eq(stationBuildings.buildingKey, 'dock')));
  await setTestResources(target, 20_000);
  const full = calculateBuildingUpgradeCost('dock', 5);
  const half = applyBuildingCostDiscount(full, 0.5);

  const damaged = await building(target, 'dock');
  assert.deepEqual(damaged.repair?.fullCosts, full);
  const started = Date.now();
  await startBuildingUpgrade(target, 'dock', defenderId, undefined, true);
  assert.deepEqual(damaged.upgradeCosts, half);
  for (const { resourceKey, amount } of half) {
    assert.equal(await stockOf(target, resourceKey), 20_000 - amount, resourceKey);
  }
  const [row] = await getDb()
    .select()
    .from(stationBuildings)
    .where(and(eq(stationBuildings.stationId, target), eq(stationBuildings.buildingKey, 'dock')));
  const seconds = (row!.upgradeEndsAt!.getTime() - started) / 1_000;
  const whole = calculateBuildingBuildTime('dock', 5);
  assert.ok(seconds <= whole / 2 + 2, `${seconds} of ${whole}`);

  await cancelBuildingUpgrade(target, 'dock', defenderId);
  for (const { resourceKey } of full) assert.equal(await stockOf(target, resourceKey), 20_000);

  await startBuildingUpgrade(target, 'dock', defenderId, undefined, true);
  await runWorldTick(new Date(Date.now() + 1_000 * whole));
  const repaired = await building(target, 'dock');
  assert.deepEqual([repaired.level, repaired.repair], [5, null]);
  assert.deepEqual(repaired.upgradeCosts, calculateBuildingUpgradeCost('dock', 6));
});

test('two waves at once: every level falls once and the spilled stock lies in the debris once', async () => {
  await setTestBuildingLevel(target, 'warehouse', 10);
  const before = calculateStorageCapacity(10, 1);
  await setTestResources(target, { astatine: before });
  const waves = [await launch(8, 'warehouse'), await launch(8, 'warehouse')];
  const trips = await Promise.all(waves.map(({ id }) => outbound(id)));
  // The same arrival twice, too: a wave counts once.
  await Promise.all([...trips, ...trips].map((trip) => settleTripArrival(trip)));

  const reports = await Promise.all(waves.map(({ id }) => getUserCombatReport(defenderId, id)));
  const warehouse = await building(target, 'warehouse');
  const lost = reports.reduce((sum, report) => sum + report.levelsLost, 0);
  assert.equal(warehouse.level, 10 - lost);
  // The second wave builds on what the first one left.
  const total = ((await survivors(waves[0]!.id)) + (await survivors(waves[1]!.id))) * 10;
  let level = 10;
  let left = total;
  while (left >= levelToughness(level)) left -= levelToughness(level--);
  assert.ok(Math.abs(warehouse.level - level) <= 1 && warehouse.level >= level);

  const stock = await stockOf(target, 'astatine');
  assert.equal(stock, calculateStorageCapacity(warehouse.level, 1));
  const looted = reports.reduce((sum, { loot }) => sum + (loot['astatine'] ?? 0), 0);
  const fields = await debris();
  assert.ok(fields.length <= 2);
  const inDebris = fields.reduce((sum, { amount }) => sum + amount, 0);
  assert.equal(stock + looted + inDebris, before, 'nothing vanishes or doubles');
});

test('a building hit that takes the last integrity destroys the station exactly once', async () => {
  await setTestBuildingLevel(target, 'warehouse', 5);
  await getDb()
    .update(stations)
    .set({ integrity: 5, integrityUpdatedAt: new Date() })
    .where(eq(stations.id, target));
  const waves = [await launch(8, 'warehouse'), await launch(8, 'warehouse')];
  const trips = await Promise.all(waves.map(({ id }) => outbound(id)));
  await Promise.all(trips.map((trip) => settleTripArrival(trip)));
  const reports = await Promise.all(waves.map(({ id }) => getUserCombatReport(attackerId, id)));
  assert.equal(reports.filter((report) => report.stationDestroyed).length, 1);
  assert.equal(reports.filter((report) => report.winner === null).length, 1);
  const [row] = await getDb().select().from(stations).where(eq(stations.id, target));
  assert.ok(row?.destroyedAt);
});

test('the station defense loses its highest upgrade first and shares the leftover', async () => {
  for (const [key, level] of [
    ['armor_plating', 2],
    ['guardian_cannon', 3],
    ['defense_drones', 0],
    ['minefield', 0],
  ] as const) {
    await setTestBuildingLevel(target, key, level);
  }
  const { id } = await launch(4, 'station_defense');
  await land(id);
  const count = await survivors(id);
  assert.ok(count * 10 >= levelToughness(3) && count * 10 < levelToughness(3) + levelToughness(2));
  const upgrades = await getStationDefenseUpgrades(target, defenderId);
  const levels = Object.fromEntries(upgrades.map((u) => [u.definition.key, u.level]));
  assert.deepEqual([levels['armor_plating'], levels['guardian_cannon']], [2, 2]);
  const cannon = upgrades.find((u) => u.definition.key === 'guardian_cannon');
  assert.ok(cannon?.repair);
  const [row] = await getDb().select().from(stations).where(eq(stations.id, target));
  assert.equal(row?.defenseDamage, count * 10 - levelToughness(3));
});

test('without a target the defense is hit, also by an attack from before targets existed', async () => {
  // Nothing left to lose: the wave still costs the whole integrity damage.
  for (const key of ['armor_plating', 'guardian_cannon', 'defense_drones', 'minefield'] as const) {
    await setTestBuildingLevel(target, key, 0);
  }
  const { id, bombTarget } = await launch(8);
  assert.equal(bombTarget, 'station_defense');
  await getDb().update(combatMissions).set({ bombTarget: null }).where(eq(combatMissions.id, id));
  const levels = Object.fromEntries(
    (await getStationBuildings(target)).map((row) => [row.definition.key, row.level])
  );
  await land(id);
  const report = await getUserCombatReport(defenderId, id);
  assert.deepEqual([report.bombTarget, report.levelsLost], ['station_defense', 0]);
  assert.equal(report.integrityDamage, integrityWaveDamage(await survivors(id), levels));

  // A report finished before the release names no target.
  await getDb()
    .update(combatMissions)
    .set({ bombTarget: null, levelsLost: null, leftoverDamage: null })
    .where(eq(combatMissions.id, id));
  const old = await getUserCombatReport(defenderId, id);
  assert.deepEqual(
    [old.bombTarget, old.buildingDamage, old.integrityDamage],
    [null, null, report.integrityDamage]
  );
});

test('only bombers aim, and the forecast answers in ranges from the scanned tiers', async () => {
  const fleet = { merlin: 20, hammer: 8 };
  const ask = (ships: Record<string, number>, bombTarget?: BombTarget) =>
    getAttackForecast({
      userId: attackerId,
      stationId: base,
      targetStationId: target,
      fleet: ships,
      ...(bombTarget ? { bombTarget } : {}),
    });
  await assert.rejects(ask({ merlin: 20 }, 'dock'), /Only bombers/);
  await assert.rejects(
    startAttack({
      userId: attackerId,
      stationId: base,
      targetStationId: target,
      fleet: { merlin: 1 },
      bombTarget: 'dock',
    }),
    /Only bombers/
  );
  assert.equal((await ask({ merlin: 20 })).siege, null);
  assert.deepEqual(await ask(fleet), await ask(fleet, 'station_defense'));

  await setTestBuildingLevel(target, 'dock', 5);
  const five = await ask(fleet, 'dock');
  await setTestBuildingLevel(target, 'dock', 9);
  assert.deepEqual(await ask(fleet, 'dock'), five, 'level 5 and 9 look the same');
  const { id } = await launch(8, 'dock');
  await land(id);
  const report = await getUserCombatReport(attackerId, id);
  const { levelsLost, integrityDamage } = five.siege!;
  assert.ok(levelsLost.min <= report.levelsLost && report.levelsLost <= levelsLost.max);
  assert.ok(integrityDamage.min <= report.integrityDamage);
  assert.ok(report.integrityDamage <= integrityDamage.max);
});

test('a damaged Hangar grounds the ships beyond its crew', async () => {
  await setTestBuildingLevel(base, 'hangar', 2); // 34 crew
  const attack = (merlin: number) =>
    startAttack({
      userId: attackerId,
      stationId: base,
      targetStationId: target,
      fleet: { merlin },
    });
  await assert.rejects(attack(35), /grounded/);
  await attack(30);
  await assert.rejects(attack(5), /room for 4 more/);
  await attack(4);
});

test('miners beyond a damaged Dock wait docked and go on by themselves after the repair', async () => {
  const db = getDb();
  await setTestBuildingLevel(target, 'dock', 5);
  await setTestBuildingLevel(target, 'scanner', 5);
  await db
    .update(stationSpacecrafts)
    .set({ amount: 30 })
    .where(
      and(eq(stationSpacecrafts.stationId, target), eq(stationSpacecrafts.spacecraftKey, 'mole'))
    );
  const [asteroid] = await db
    .insert(asteroids)
    .values({ x: 400, y: 0, chunkX: 0, chunkY: 0, size: 'medium', sectorId })
    .returning();
  await db.insert(asteroidVeins).values({
    asteroidId: asteroid!.id,
    veinType: 'primary',
    resourceKey: 'carbon',
    remainingAmount: 1_000_000,
  });
  await createAsteroidAssignment({
    userId: defenderId,
    asteroidId: asteroid!.id,
    stationId: target,
    spacecraftKey: 'mole',
    assignedAmount: 30,
  });
  const jobs = () =>
    db
      .select()
      .from(asteroidAssignments)
      .where(eq(asteroidAssignments.stationId, target))
      .orderBy(asc(asteroidAssignments.assignedAt));
  const flying = async () =>
    (
      await db
        .select({ groupSize: spacecraftTrips.groupSize })
        .from(spacecraftTrips)
        .innerJoin(
          stationSpacecrafts,
          eq(stationSpacecrafts.id, spacecraftTrips.stationSpacecraftId)
        )
        .where(
          and(eq(stationSpacecrafts.stationId, target), eq(spacecraftTrips.status, 'traveling'))
        )
    ).reduce((sum, { groupSize }) => sum + groupSize, 0);
  const fleet = async () =>
    (
      await db
        .select()
        .from(stationSpacecrafts)
        .where(
          and(
            eq(stationSpacecrafts.stationId, target),
            eq(stationSpacecrafts.spacecraftKey, 'mole')
          )
        )
    )[0]!;

  // The Dock falls to level 1 (22 crew, 11 Moles) while the group is out.
  await db
    .update(stationBuildings)
    .set({ level: 1 })
    .where(and(eq(stationBuildings.stationId, target), eq(stationBuildings.buildingKey, 'dock')));
  let now = Date.now();
  for (let i = 0; i < 40 && (await jobs())[0]!.waitingAmount === 0; i++) {
    now += HOUR_MS / 4;
    await runWorldTick(new Date(now));
  }
  const [job] = await jobs();
  assert.deepEqual([job?.assignedAmount, job?.waitingAmount], [30, 19]);
  assert.equal(await flying(), 11);
  assert.equal((await fleet()).lockedAmount, 11);

  await setTestBuildingLevel(target, 'dock', 5);
  now += 1_000;
  // Two ticks at once start them once.
  await Promise.all([runWorldTick(new Date(now)), runWorldTick(new Date(now))]);
  const resumed = await jobs();
  assert.equal(
    resumed.reduce((sum, { assignedAmount }) => sum + assignedAmount, 0),
    30
  );
  assert.ok(resumed.every(({ waitingAmount }) => waitingAmount === 0));
  assert.equal(await flying(), 30);
  assert.equal((await fleet()).lockedAmount, 30);
});

test('a grounded transport route waits as a whole and starts again after the repair', async () => {
  const db = getDb();
  const colony = await createTestStation({
    userId: defenderId,
    sectorId,
    name: 'Colony',
    x: 300,
  });
  await db
    .insert(stationSpacecrafts)
    .values({ stationId: target, spacecraftKey: 'courier', amount: 15 });
  await setTestBuildingLevel(target, 'dock', 3);
  await createTransportRoute({
    userId: defenderId,
    stationId: target,
    targetStationId: colony.id,
    spacecraftKey: 'courier',
    amount: 15,
    resourceKey: 'carbon',
    keepAmount: 0,
  });
  const route = async () =>
    (await db.select().from(transportRoutes).where(eq(transportRoutes.fromStationId, target)))[0]!;
  await setTestBuildingLevel(target, 'dock', 1);
  let now = Date.now();
  for (let i = 0; i < 20 && !(await route()).waiting; i++) {
    now += HOUR_MS / 4;
    await runWorldTick(new Date(now));
  }
  assert.equal((await route()).waiting, true);
  await setTestBuildingLevel(target, 'dock', 3);
  await runWorldTick(new Date(now + 1_000));
  assert.equal((await route()).waiting, false);
});
