import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { combatMissions } from '../../src/lib/db/schema/combat-missions.js';
import { asteroids } from '../../src/lib/db/schema/asteroids.js';
import { sectors } from '../../src/lib/db/schema/sectors.js';
import { spacecraftBuildOrders } from '../../src/lib/db/schema/spacecraft-build-orders.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { spawnSlots } from '../../src/lib/db/schema/spawn-slots.js';
import { stationResources } from '../../src/lib/db/schema/station-resources.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import { users } from '../../src/lib/db/schema/users.js';
import { worldMissions } from '../../src/lib/db/schema/world-missions.js';
import { getUserCombatReports, startAttack } from '../../src/services/combat/combat.js';
import { getRanking } from '../../src/services/ranking/ranking.js';
import { createStation, getUserStations } from '../../src/services/station/station.js';
import { runWorldTick } from '../../src/services/simulation/simulation.js';
import { settleTripArrival } from '../../src/services/transport/trip-arrivals.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  grantResearch,
  setTestResources,
  setTestBuildingLevel,
} from '../helpers/fixtures.js';

let attackerUserId = '';
let defenderUserId = '';
let attackerStationId = '';
let defenderStationId = '';
let sectorId = '';

before(async () => {
  await runMigrations();
  await initDb();
});

beforeEach(async () => {
  const oldDate = new Date(Date.now() - 48 * 60 * 60 * 1_000);
  const [attacker, defender, sector] = await Promise.all([
    createTestUser({ createdAt: oldDate }),
    createTestUser({ createdAt: oldDate }),
    createTestSector(),
  ]);
  attackerUserId = attacker.id;
  defenderUserId = defender.id;
  sectorId = sector.id;
  const [attackerStation, defenderStation] = await Promise.all([
    createTestStation({ userId: attacker.id, sectorId, name: 'Attacker' }),
    createTestStation({ userId: defender.id, sectorId, name: 'Defender', x: 1 }),
  ]);
  attackerStationId = attackerStation.id;
  defenderStationId = defenderStation.id;
  await getDb()
    .insert(stationSpacecrafts)
    .values([
      { stationId: attackerStationId, spacecraftKey: 'merlin', amount: 6 },
      { stationId: attackerStationId, spacecraftKey: 'hammer', amount: 2 },
    ]);
  await setTestBuildingLevel(attackerStationId, 'hangar', 5);
});

afterEach(async () => {
  await deleteTestData({ userIds: [attackerUserId, defenderUserId], sectorIds: [sectorId] });
});

after(closeDb);

test('a mixed fleet travels at bomber speed, hides its composition and damages integrity', async () => {
  const started = await startAttack({
    userId: attackerUserId,
    stationId: attackerStationId,
    targetStationId: defenderStationId,
    fleet: { merlin: 3, hammer: 1 },
  });
  const outbound = await outboundTrip(started.id);
  const [hammerRow] = await getDb()
    .select({ id: stationSpacecrafts.id })
    .from(stationSpacecrafts)
    .where(
      and(
        eq(stationSpacecrafts.stationId, attackerStationId),
        eq(stationSpacecrafts.spacecraftKey, 'hammer')
      )
    );
  assert.equal(outbound.stationSpacecraftId, hammerRow!.id);
  assert.equal(outbound.groupSize, 4);

  const incoming = (await getUserCombatReports(defenderUserId)).find((r) => r.id === started.id);
  assert.equal(incoming?.status, 'traveling');
  assert.equal(incoming.attackerFleet, null);
  assert.equal(incoming.attackerAmount, null);
  assert.equal(incoming.arrivesAt, outbound.arrivesAt.toISOString());

  assert.equal((await settleTripArrival(outbound)).settled, true);
  const report = (await getUserCombatReports(attackerUserId)).find((r) => r.id === started.id);
  assert.equal(report?.winner, 'attacker');
  // 10 damage against the hull of seven level 1 buildings: 10 of 140.
  assert.equal(report.integrityDamage, 7);
  // The attacker sees the coarse tier, the defender the exact value.
  assert.equal(report.defenderIntegrity, 100);
  assert.equal(report.stationDestroyed, false);
  const defenderView = (await getUserCombatReports(defenderUserId)).find(
    (r) => r.id === started.id
  );
  assert.equal(defenderView?.defenderIntegrity, 93);
});

test("the attacker's Siege Doctrine and the defender's Damage Control scale the damage", async () => {
  await grantResearch(attackerUserId, { siege_doctrine: 5 });
  await grantResearch(defenderUserId, { damage_control: 1 });
  const started = await startAttack({
    userId: attackerUserId,
    stationId: attackerStationId,
    targetStationId: defenderStationId,
    fleet: { merlin: 3, hammer: 1 },
  });
  await settleTripArrival(await outboundTrip(started.id));
  const report = (await getUserCombatReports(defenderUserId)).find((r) => r.id === started.id);
  // 7.14 × 1.5 × 0.6
  assert.equal(report?.integrityDamage, 6);
  assert.equal(report.defenderIntegrity, 94);
});

test('Structural Reinforcement regenerates to 125 and a wave hits from there', async () => {
  await grantResearch(defenderUserId, { structural_reinforcement: 1 });
  await getDb()
    .update(stations)
    .set({ integrity: 100, integrityUpdatedAt: new Date(Date.now() - 30 * 3_600_000) })
    .where(eq(stations.id, defenderStationId));
  const [own] = await getUserStations(defenderUserId);
  assert.equal(own?.integrity, 125);
  assert.equal(own.maxIntegrity, 125);
  const started = await startAttack({
    userId: attackerUserId,
    stationId: attackerStationId,
    targetStationId: defenderStationId,
    fleet: { merlin: 3, hammer: 1 },
  });
  await settleTripArrival(await outboundTrip(started.id));
  const report = (await getUserCombatReports(defenderUserId)).find((r) => r.id === started.id);
  assert.equal(report?.defenderIntegrity, 118);
});

test('a losing probe learns nothing about the integrity', async () => {
  await getDb()
    .update(stationSpacecrafts)
    .set({ amount: 20 })
    .where(
      and(
        eq(stationSpacecrafts.stationId, defenderStationId),
        eq(stationSpacecrafts.spacecraftKey, 'mole')
      )
    );
  const probe = await startAttack({
    userId: attackerUserId,
    stationId: attackerStationId,
    targetStationId: defenderStationId,
    fleet: { merlin: 1 },
  });
  await settleTripArrival(await outboundTrip(probe.id));
  const report = (await getUserCombatReports(attackerUserId)).find((r) => r.id === probe.id);
  assert.equal(report?.winner, 'defender');
  assert.equal(report.defenderIntegrity, null);
  const defenderView = (await getUserCombatReports(defenderUserId)).find((r) => r.id === probe.id);
  assert.equal(defenderView?.defenderIntegrity, 100);
});

test('two concurrent waves destroy a weak station exactly once and relocate its ships', async () => {
  const db = getDb();
  const refuge = await createTestStation({
    userId: defenderUserId,
    sectorId,
    name: 'Refuge',
    x: 500,
  });
  await db
    .update(stations)
    .set({ integrity: 5, integrityUpdatedAt: new Date() })
    .where(eq(stations.id, defenderStationId));
  // One defender mole is away on a trip when the station falls.
  const [mole] = await db
    .update(stationSpacecrafts)
    .set({ amount: 3, lockedAmount: 1 })
    .where(
      and(
        eq(stationSpacecrafts.stationId, defenderStationId),
        eq(stationSpacecrafts.spacecraftKey, 'mole')
      )
    )
    .returning();
  const now = new Date();
  await db.insert(spacecraftTrips).values({
    stationSpacecraftId: mole!.id,
    groupSize: 1,
    fromType: 'station',
    fromId: defenderStationId,
    fromX: 1,
    fromY: 0,
    toType: 'asteroid',
    toId: randomUUID(),
    toX: 1_000,
    toY: 0,
    departedAt: now,
    arrivesAt: new Date(now.getTime() + 3_600_000),
    purpose: 'mine',
  });

  const waves = await Promise.all(
    [1, 2].map(() =>
      startAttack({
        userId: attackerUserId,
        stationId: attackerStationId,
        targetStationId: defenderStationId,
        fleet: { merlin: 3, hammer: 1 },
      })
    )
  );
  const trips = await Promise.all(waves.map((wave) => outboundTrip(wave.id)));
  await Promise.all(trips.map((trip) => settleTripArrival(trip)));

  const reports = (await getUserCombatReports(attackerUserId)).filter((r) =>
    waves.some((wave) => wave.id === r.id)
  );
  assert.equal(reports.filter((r) => r.stationDestroyed).length, 1);
  assert.equal(reports.filter((r) => r.winner === null).length, 1);
  assert.equal(
    (
      await db
        .select()
        .from(asteroids)
        .where(and(eq(asteroids.sectorId, sectorId), eq(asteroids.kind, 'debris')))
    ).length,
    1
  );

  assert.deepEqual(
    (await getUserStations(defenderUserId)).map((station) => station.id),
    [refuge.id]
  );
  assert.equal((await getRanking(defenderUserId, 1)).me?.stationCount, 1);
  await assert.rejects(
    startAttack({
      userId: attackerUserId,
      stationId: attackerStationId,
      targetStationId: defenderStationId,
      fleet: { merlin: 1 },
    }),
    /invalid attack target/i
  );

  const [relocation] = await db
    .select()
    .from(spacecraftTrips)
    .where(and(eq(spacecraftTrips.toId, refuge.id), eq(spacecraftTrips.purpose, 'relocate')));
  assert.equal(relocation?.groupSize, 1);
  assert.equal((await settleTripArrival(relocation)).settled, true);
  const [refugeMoles] = await db
    .select({ amount: stationSpacecrafts.amount, lockedAmount: stationSpacecrafts.lockedAmount })
    .from(stationSpacecrafts)
    .where(
      and(eq(stationSpacecrafts.stationId, refuge.id), eq(stationSpacecrafts.spacecraftKey, 'mole'))
    );
  assert.equal(refugeMoles?.lockedAmount, 0);
});

test('a moving world mission keeps flying when its origin is destroyed', async () => {
  const db = getDb();
  await db
    .update(stations)
    .set({ integrity: 5, integrityUpdatedAt: new Date() })
    .where(eq(stations.id, defenderStationId));
  const now = new Date();
  const [mission] = await db
    .insert(worldMissions)
    .values({
      userId: defenderUserId,
      originStationId: defenderStationId,
      spacecraftKey: 'voyager',
      missionType: 'expedition',
      targetSectorX: 900,
      targetSectorY: 900,
      departedAt: now,
      arrivesAt: new Date(now.getTime() + 3_600_000),
    })
    .returning();

  const wave = await startAttack({
    userId: attackerUserId,
    stationId: attackerStationId,
    targetStationId: defenderStationId,
    fleet: { merlin: 3, hammer: 1 },
  });
  await settleTripArrival(await outboundTrip(wave.id));

  const [flying] = await db.select().from(worldMissions).where(eq(worldMissions.id, mission!.id));
  assert.equal(flying?.status, 'traveling');
  assert.deepEqual([flying.arrivesAt, flying.targetSectorX], [mission!.arrivesAt, 900]);
});

test('a colony due before the attack that destroys the last station is founded in one tick', async () => {
  const db = getDb();
  await db
    .update(stations)
    .set({ integrity: 5, integrityUpdatedAt: new Date() })
    .where(eq(stations.id, defenderStationId));
  const [sector] = await db.select().from(sectors).where(eq(sectors.id, sectorId));
  const [slot] = await db
    .insert(spawnSlots)
    .values({ sectorId, slotIndex: 9, x: 3_000, y: 0 })
    .returning();
  const wave = await startAttack({
    userId: attackerUserId,
    stationId: attackerStationId,
    targetStationId: defenderStationId,
    fleet: { merlin: 3, hammer: 1 },
  });
  const outbound = await outboundTrip(wave.id);
  const [colonization] = await db
    .insert(worldMissions)
    .values({
      userId: defenderUserId,
      originStationId: defenderStationId,
      spacecraftKey: 'settler',
      missionType: 'colonization',
      targetSectorX: sector!.sectorX,
      targetSectorY: sector!.sectorY,
      targetX: slot!.x,
      targetY: slot!.y,
      targetSlotId: slot!.id,
      colonyName: 'Lifeboat',
      departedAt: new Date(outbound.arrivesAt.getTime() - 60_000),
      arrivesAt: new Date(outbound.arrivesAt.getTime() - 1_000),
    })
    .returning();

  // Both are due in the same tick; the colony landed first, so it is not cancelled.
  await runWorldTick(new Date(outbound.arrivesAt.getTime() + 1));

  const [mission] = await db
    .select()
    .from(worldMissions)
    .where(eq(worldMissions.id, colonization!.id));
  assert.equal(mission?.status, 'arrived');
  const alive = await getUserStations(defenderUserId);
  assert.deepEqual(
    alive.map((station) => station.name),
    ['Lifeboat']
  );
});

test('fighters finished before an attack lands defend in the same tick', async () => {
  const wave = await startAttack({
    userId: attackerUserId,
    stationId: attackerStationId,
    targetStationId: defenderStationId,
    fleet: { merlin: 3, hammer: 1 },
  });
  const outbound = await outboundTrip(wave.id);
  const doneAt = new Date(outbound.arrivesAt.getTime() - 1_000);
  const db = getDb();
  // As buildSpacecrafts does: the fleet row exists before the first ship is done.
  await db.insert(stationSpacecrafts).values({
    stationId: defenderStationId,
    spacecraftKey: 'reaper',
    amount: 0,
  });
  await db.insert(spacecraftBuildOrders).values({
    stationId: defenderStationId,
    spacecraftKey: 'reaper',
    amount: 2,
    orderedAmount: 2,
    unitCost: [],
    nextAt: doneAt,
    endsAt: doneAt,
  });

  await runWorldTick(new Date(outbound.arrivesAt.getTime() + 1));

  const report = (await getUserCombatReports(defenderUserId)).find((r) => r.id === wave.id);
  assert.equal(report?.winner, 'defender');
});

test('a player who lost every station restarts with fresh attack protection', async () => {
  const db = getDb();
  await db
    .update(stations)
    .set({ destroyedAt: new Date(), integrity: 0 })
    .where(eq(stations.id, defenderStationId));
  await db.insert(spawnSlots).values({ sectorId, slotIndex: 1, x: 2_000, y: 0 });

  const restart = await createStation(defenderUserId, { name: 'Second Life', sectorId });
  assert.equal(restart.integrity, 100);
  const [defender] = await db.select().from(users).where(eq(users.id, defenderUserId));
  assert.ok(defender?.protectedUntil && defender.protectedUntil.getTime() > Date.now());
  await assert.rejects(createStation(defenderUserId, { name: 'Third', sectorId }), /already has/);
});

test('a returning mixed fleet relocates per ship type and delivers its loot once', async () => {
  const db = getDb();
  // Above the warehouse's protected 300, so the raid has something to carry home.
  await setTestResources(defenderStationId, { carbon: 1_000 });
  const raid = await startAttack({
    userId: attackerUserId,
    stationId: attackerStationId,
    targetStationId: defenderStationId,
    fleet: { merlin: 3, hammer: 1 },
  });
  assert.equal((await settleTripArrival(await outboundTrip(raid.id))).settled, true);
  const [returning] = await db.select().from(combatMissions).where(eq(combatMissions.id, raid.id));
  assert.equal(returning?.status, 'returning');
  const loot = returning.loot ?? {};
  assert.ok(Object.keys(loot).length > 0);

  // The raider's home falls to a counter wave while the raid flies back with its loot.
  const refuge = await createTestStation({
    userId: attackerUserId,
    sectorId,
    name: 'Refuge',
    x: 500,
  });
  await db
    .update(stations)
    .set({ integrity: 5, integrityUpdatedAt: new Date() })
    .where(eq(stations.id, attackerStationId));
  await db
    .update(stationSpacecrafts)
    .set({ amount: stationSpacecrafts.lockedAmount })
    .where(eq(stationSpacecrafts.stationId, attackerStationId));
  await db.insert(stationSpacecrafts).values([
    { stationId: defenderStationId, spacecraftKey: 'merlin', amount: 3 },
    { stationId: defenderStationId, spacecraftKey: 'hammer', amount: 1 },
  ]);
  const counter = await startAttack({
    userId: defenderUserId,
    stationId: defenderStationId,
    targetStationId: attackerStationId,
    fleet: { merlin: 3, hammer: 1 },
  });
  await settleTripArrival(await outboundTrip(counter.id));

  const [resolved] = await db.select().from(combatMissions).where(eq(combatMissions.id, raid.id));
  assert.equal(resolved?.status, 'resolved');
  const relocations = await db
    .select({ trip: spacecraftTrips, spacecraftKey: stationSpacecrafts.spacecraftKey })
    .from(spacecraftTrips)
    .innerJoin(stationSpacecrafts, eq(spacecraftTrips.stationSpacecraftId, stationSpacecrafts.id))
    .where(and(eq(spacecraftTrips.toId, refuge.id), eq(spacecraftTrips.purpose, 'relocate')));
  assert.deepEqual(
    Object.fromEntries(relocations.map((row) => [row.spacecraftKey, row.trip.groupSize])),
    returning.attackerSurvivors
  );
  assert.equal(relocations.length, 2);

  const refugeStock = async () =>
    Object.fromEntries(
      (
        await db.select().from(stationResources).where(eq(stationResources.stationId, refuge.id))
      ).map((row) => [row.resourceKey, row.amount])
    );
  const stockBefore = await refugeStock();
  for (const { trip } of relocations) {
    assert.equal((await settleTripArrival(trip)).settled, true);
    assert.equal((await settleTripArrival(trip)).settled, false);
  }
  const stockAfter = await refugeStock();
  for (const [key, amount] of Object.entries(loot)) {
    assert.equal(stockAfter[key], (stockBefore[key] ?? 0) + amount, key);
  }
});

async function outboundTrip(missionId: string) {
  const [mission] = await getDb()
    .select()
    .from(combatMissions)
    .where(eq(combatMissions.id, missionId));
  const [trip] = await getDb()
    .select()
    .from(spacecraftTrips)
    .where(eq(spacecraftTrips.id, mission!.outboundTripId));
  return trip!;
}
