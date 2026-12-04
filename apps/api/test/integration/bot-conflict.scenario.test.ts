import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { and, eq, inArray } from 'drizzle-orm';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { botControllers } from '../../src/lib/db/schema/bot-controllers.js';
import { combatMissions } from '../../src/lib/db/schema/combat-missions.js';
import { asteroids } from '../../src/lib/db/schema/asteroids.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { runWorldTick } from '../../src/services/simulation/simulation.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  setTestResources,
} from '../helpers/fixtures.js';

before(async () => {
  await runMigrations();
  await initDb();
});

after(async () => {
  await closeDb();
});

test('scenario: a warlord bot raids a neighbour and a bot salvages the debris', async () => {
  const db = getDb();
  const start = new Date();
  const established = new Date(start.getTime() - 48 * 60 * 60_000);
  // Bots past the beginner missions, which would otherwise come before raids and salvage.
  const [warlord, neighbour, sector] = await Promise.all([
    createTestUser({ createdAt: established, onboardingHiddenAt: start }),
    createTestUser({ createdAt: established, onboardingHiddenAt: start }),
    createTestSector(),
  ]);
  const origin = sector.sectorX * 10;
  const [raider, target] = await Promise.all([
    createTestStation({ userId: warlord.id, sectorId: sector.id, x: origin, y: origin }),
    createTestStation({ userId: neighbour.id, sectorId: sector.id, x: origin + 50, y: origin }),
  ]);
  await db.insert(stationSpacecrafts).values([
    { stationId: raider.id, spacecraftKey: 'merlin', amount: 6 },
    { stationId: raider.id, spacecraftKey: 'collector', amount: 1 },
  ]);
  await setTestResources(target.id, { carbon: 3_000, titanium: 3_000 });
  await db.insert(botControllers).values({
    userId: warlord.id,
    strategy: 'goal_v1',
    strategyVersion: '1',
    profile: 'warlord',
    nextDecisionAt: start,
  });

  let combatResolved = false;
  let salvaged = false;
  // Mined-out debris is deleted, so remember every wreck the battle left.
  const debrisIds = new Set<string>();
  // Bots and due work advance together in five-minute steps for up to two virtual days.
  for (let step = 0; step < 576 && !salvaged; step += 1) {
    const now = new Date(start.getTime() + step * 5 * 60_000);
    await runWorldTick(now);
    const [combat] = await db
      .select({ status: combatMissions.status })
      .from(combatMissions)
      .where(eq(combatMissions.attackerStationId, raider.id));
    combatResolved = combat?.status === 'resolved';
    const debris = await db
      .select({ id: asteroids.id })
      .from(asteroids)
      .where(and(eq(asteroids.sectorId, sector.id), eq(asteroids.kind, 'debris')));
    for (const { id } of debris) debrisIds.add(id);
    if (debrisIds.size === 0) continue;
    // A salvager's cargo from the wreck has reached the raider's station.
    const [delivery] = await db
      .select({ id: spacecraftTrips.id })
      .from(spacecraftTrips)
      .where(
        and(
          eq(spacecraftTrips.purpose, 'mining_return'),
          eq(spacecraftTrips.status, 'arrived'),
          eq(spacecraftTrips.toId, raider.id),
          inArray(spacecraftTrips.fromId, [...debrisIds])
        )
      )
      .limit(1);
    salvaged = delivery !== undefined;
  }

  assert.ok(combatResolved, 'the warlord bot must launch an attack that resolves');
  assert.ok(salvaged, 'the debris from that attack must be salvaged by a bot');

  await deleteTestData({ userIds: [warlord.id, neighbour.id], sectorIds: [sector.id] });
});
