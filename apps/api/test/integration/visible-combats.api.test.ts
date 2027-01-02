import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import type { VisibleCombat, WorldChunkResponse } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { allianceMembers, alliances } from '../../src/lib/db/schema/alliances.js';
import { combatMissions } from '../../src/lib/db/schema/combat-missions.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { createAlliance } from '../../src/services/alliance/index.js';
import { startAttack } from '../../src/services/combat/combat.js';
import { settleTripArrival } from '../../src/services/transport/trip-arrivals.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  setTestBuildingLevel,
} from '../helpers/fixtures.js';
import { authHeaders, buildTestApp } from '../helpers/test-app.js';

// Far from the other suites' stations, so their battles never show up in this view.
const X = 700_000;
const RANGE = 'minChunkX=699&maxChunkX=701&minChunkY=-1&maxChunkY=1';
const app = await buildTestApp();
const ids: Record<'attacker' | 'ally' | 'defender' | 'neighbour' | 'stranger', string> = {
  attacker: '',
  ally: '',
  defender: '',
  neighbour: '',
  stranger: '',
};
let sectorId = '';
let allianceId = '';
let attackerStationId = '';
let defenderStationId = '';

before(async () => {
  await runMigrations();
  await initDb();
  const createdAt = new Date(Date.now() - 48 * 60 * 60 * 1_000);
  for (const name of ['attacker', 'ally', 'defender', 'neighbour', 'stranger'] as const) {
    ids[name] = (await createTestUser({ createdAt })).id;
  }
  sectorId = (await createTestSector()).id;
  const at = (userId: string, x: number) => createTestStation({ userId, sectorId, x });
  attackerStationId = (await at(ids.attacker, X - 20_000)).id;
  defenderStationId = (await at(ids.defender, X)).id;
  await getDb()
    .update(stationBuildings)
    .set({ level: 3 })
    .where(
      and(
        eq(stationBuildings.stationId, (await at(ids.neighbour, X + 1_000)).id),
        eq(stationBuildings.buildingKey, 'scanner')
      )
    );
  await at(ids.stranger, X + 40_000);
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId: attackerStationId, spacecraftKey: 'merlin', amount: 60 });
  await setTestBuildingLevel(attackerStationId, 'hangar', 10);
  await setMoles(12);
  const { alliance } = await createAlliance(ids.attacker, { name: `B ${X}`, tag: 'BTL' });
  allianceId = alliance!.id;
  await getDb()
    .insert(allianceMembers)
    .values({ userId: ids.ally, allianceId, role: 'member', joinedAt: new Date(0) });
});

after(async () => {
  await deleteTestData({ userIds: Object.values(ids), sectorIds: [sectorId] });
  await getDb().delete(alliances).where(eq(alliances.id, allianceId));
  await app.close();
  await closeDb();
});

const setMoles = (amount: number) =>
  getDb()
    .update(stationSpacecrafts)
    .set({ amount })
    .where(
      and(
        eq(stationSpacecrafts.stationId, defenderStationId),
        eq(stationSpacecrafts.spacecraftKey, 'mole')
      )
    );

/** Fights the battle now and returns the mission. */
async function fight(merlins: number) {
  const { id } = await startAttack({
    userId: ids.attacker,
    stationId: attackerStationId,
    targetStationId: defenderStationId,
    fleet: { merlin: merlins },
  });
  const db = getDb();
  const mission = async () =>
    (await db.select().from(combatMissions).where(eq(combatMissions.id, id)))[0]!;
  const { outboundTripId } = await mission();
  const [trip] = await db
    .update(spacecraftTrips)
    .set({ arrivesAt: new Date(Date.now() - 1_000) })
    .where(eq(spacecraftTrips.id, outboundTripId))
    .returning();
  await settleTripArrival(trip!);
  return mission();
}

async function battlesOf(who: keyof typeof ids, id: string): Promise<VisibleCombat[]> {
  const response = await app.inject({
    method: 'GET',
    url: `/api/world/combats?${RANGE}&scannerBypass=true`,
    headers: authHeaders(app, ids[who]),
  });
  assert.equal(response.statusCode, 200, response.body);
  return response
    .json<VisibleCombat[]>()
    .filter((battle) => (battle.kind === 'report' ? battle.report.id : battle.id) === id);
}

test('both sides and their alliance get the report, a scanner only sizes, others nothing', async () => {
  const mission = await fight(20);
  assert.equal(mission.winner, 'attacker');
  assert.ok(mission.returnTripId);

  for (const who of ['attacker', 'ally', 'defender'] as const) {
    const [battle] = await battlesOf(who, mission.id);
    assert.equal(battle?.kind, 'report', who);
    assert.equal(battle.report.returnTripId, mission.returnTripId);
    assert.equal(battle.report.side, who === 'defender' ? 'defender' : 'attacker');
    assert.deepEqual(battle.report.scouting?.dockedShips, { mole: 12 });
  }

  // The exact object: nothing but the listed fields may ever reach an outsider.
  const [contact] = await battlesOf('neighbour', mission.id);
  assert.ok(contact?.kind === 'contact');
  assert.deepEqual(contact, {
    kind: 'contact',
    id: mission.id,
    stationId: defenderStationId,
    x: X,
    y: 0,
    arrivesAt: contact.arrivesAt,
    returnTripId: mission.returnTripId,
    bearing: Math.PI,
    winner: 'attacker',
    stationDestroyed: false,
    attackers: { before: 'medium', after: 'medium' },
    defenders: { before: 'medium', after: null },
  });
  // The client holds the debris of this battle back, not older fields: it needs their age.
  const chunks = await app.inject({
    method: 'GET',
    url: `/api/world/chunks?${RANGE}`,
    headers: authHeaders(app, ids.neighbour),
  });
  const debris = chunks
    .json<WorldChunkResponse>()
    .asteroids.find((rock) => rock.kind === 'debris' && Math.hypot(rock.x - X, rock.y) < 700);
  assert.ok(debris?.createdAt && debris.createdAt >= contact.arrivesAt);

  // The query asks for the bypass; only admins get it.
  assert.deepEqual(await battlesOf('stranger', mission.id), []);
});

test('a member who joined after the battle does not get its report', async () => {
  const mission = await fight(20);
  const joined = (joinedAt: Date) =>
    getDb().update(allianceMembers).set({ joinedAt }).where(eq(allianceMembers.userId, ids.ally));
  await joined(new Date());
  assert.deepEqual(await battlesOf('ally', mission.id), []);
  await joined(new Date(0));
  assert.equal((await battlesOf('ally', mission.id)).length, 1);
});

test('a wiped-out attacker never learns the defending ships', async () => {
  await setMoles(200);
  const mission = await fight(1);
  assert.equal(mission.winner, 'defender');
  for (const who of ['attacker', 'ally'] as const) {
    const [battle] = await battlesOf(who, mission.id);
    assert.ok(battle?.kind === 'report');
    assert.equal(battle.report.scouting, null);
    assert.equal(battle.report.defenderShipLosses, null);
  }
});

test('a battle leaves the map after its scene', async () => {
  const mission = await fight(1);
  await getDb()
    .update(spacecraftTrips)
    .set({ arrivesAt: new Date(Date.now() - 120_000) })
    .where(eq(spacecraftTrips.id, mission.outboundTripId));
  assert.deepEqual(await battlesOf('attacker', mission.id), []);
});
