import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { after, before, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import { AppError } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { alliances } from '../../src/lib/db/schema/alliances.js';
import { combatMissions } from '../../src/lib/db/schema/combat-missions.js';
import { logbookEntries } from '../../src/lib/db/schema/logbook-entries.js';
import { spacecraftTrips } from '../../src/lib/db/schema/spacecraft-trips.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import {
  acceptRelation,
  createAlliance,
  endRelation,
  proposeRelation,
} from '../../src/services/alliance/index.js';
import { listDiplomacy, startAttack } from '../../src/services/combat/index.js';
import { settleTripArrival } from '../../src/services/transport/trip-arrivals.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
} from '../helpers/fixtures.js';

const userIds: string[] = [];
const sectorIds: string[] = [];
const oldDate = new Date(Date.now() - 48 * 60 * 60 * 1_000);
const HOUR = 60 * 60 * 1_000;

before(async () => {
  await runMigrations();
  await initDb();
});

after(async () => {
  await deleteTestData({ userIds, sectorIds });
  await closeDb();
});

const rejects = (promise: Promise<unknown>, message: RegExp) =>
  assert.rejects(
    promise,
    (error: unknown) => error instanceof AppError && message.test(error.message)
  );

/** A founder with a fresh alliance. */
async function alliance() {
  const founder = await createTestUser({ createdAt: oldDate });
  userIds.push(founder.id);
  const tag = `D${Math.random().toString(36).slice(2, 6)}`;
  const state = await createAlliance(founder.id, { tag, name: `Alliance ${tag}` });
  return { founderId: founder.id, id: state.alliance!.id };
}

test('pacts need acceptance and are limited to three; proposals stay between the two alliances', async () => {
  const [a, b, c, d, e, outsider] = await Promise.all([1, 2, 3, 4, 5, 6].map(() => alliance()));
  await proposeRelation(a!.founderId, a!.id, { targetAllianceId: b!.id, kind: 'nap' });
  await rejects(
    proposeRelation(b!.founderId, b!.id, { targetAllianceId: a!.id, kind: 'ally' }),
    /End the current relation/
  );
  const [proposal] = await listDiplomacy(b!.founderId, b!.id);
  assert.deepEqual([proposal!.status, proposal!.proposedByUs], ['proposed', false]);
  assert.deepEqual(await listDiplomacy(outsider!.founderId, a!.id), []);
  await rejects(acceptRelation(a!.founderId, a!.id, proposal!.id), /other alliance/);
  await rejects(acceptRelation(outsider!.founderId, outsider!.id, proposal!.id), /not found/);
  await acceptRelation(b!.founderId, b!.id, proposal!.id);
  assert.equal((await listDiplomacy(outsider!.founderId, a!.id))[0]?.status, 'active');

  for (const target of [c!, d!, e!]) {
    await proposeRelation(a!.founderId, a!.id, { targetAllianceId: target.id, kind: 'ally' });
  }
  await rejects(
    proposeRelation(a!.founderId, a!.id, { targetAllianceId: outsider!.id, kind: 'ally' }),
    /already has 3/
  );
  // NAPs are unlimited, and incoming proposals do not block the other side.
  await proposeRelation(a!.founderId, a!.id, { targetAllianceId: outsider!.id, kind: 'nap' });

  const entries = await getDb()
    .select()
    .from(logbookEntries)
    .where(and(eq(logbookEntries.userId, b!.founderId), eq(logbookEntries.type, 'alliance')));
  assert.ok(entries.some((entry) => entry.summary.includes('entered a non-aggression pact')));
});

test('war starts at once, ends only after 48 hours and scores battles between the members', async () => {
  const [a, b] = [await alliance(), await alliance()];
  const sector = await createTestSector();
  sectorIds.push(sector.id);
  const [attackerStation, targetStation] = await Promise.all([
    createTestStation({ userId: a.founderId, sectorId: sector.id, name: 'A' }),
    createTestStation({ userId: b.founderId, sectorId: sector.id, name: 'B', x: 1 }),
  ]);
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId: attackerStation.id, spacecraftKey: 'merlin', amount: 3 });

  const declaredAt = new Date(Date.now() - HOUR);
  await proposeRelation(a.founderId, a.id, { targetAllianceId: b.id, kind: 'war' }, declaredAt);
  const [war] = await listDiplomacy(a.founderId, a.id);
  assert.equal(war!.status, 'active');
  assert.deepEqual(war!.warScore?.ours, {
    shipsDestroyed: 0,
    levelsDestroyed: 0,
    stationsDestroyed: 0,
  });

  const attack = await startAttack({
    userId: a.founderId,
    stationId: attackerStation.id,
    targetStationId: targetStation.id,
    fleet: { merlin: 3 },
  });
  const [mission] = await getDb()
    .select()
    .from(combatMissions)
    .where(eq(combatMissions.id, attack.id));
  const [trip] = await getDb()
    .select()
    .from(spacecraftTrips)
    .where(eq(spacecraftTrips.id, mission!.outboundTripId));
  await settleTripArrival(trip!);
  const [resolved] = await getDb()
    .select()
    .from(combatMissions)
    .where(eq(combatMissions.id, attack.id));

  const score = (await listDiplomacy(b.founderId, b.id))[0]?.warScore;
  assert.ok(score);
  assert.equal(score.theirs.shipsDestroyed, resolved!.defenderLosses);
  assert.equal(score.ours.shipsDestroyed, resolved!.attackerLosses);
  assert.equal(score.theirs.levelsDestroyed, 0);
  await getDb()
    .update(combatMissions)
    .set({ levelsLost: { armor_plating: { from: 5, to: 3 }, minefield: { from: 2, to: 1 } } })
    .where(eq(combatMissions.id, attack.id));
  const sieged = (await listDiplomacy(b.founderId, b.id))[0]?.warScore;
  assert.deepEqual([sieged?.theirs.levelsDestroyed, sieged?.ours.levelsDestroyed], [3, 0]);

  await rejects(endRelation(b.founderId, b.id, war!.id), /48 hours/);
  await endRelation(b.founderId, b.id, war!.id, new Date(declaredAt.getTime() + 48 * HOUR));
  assert.deepEqual(await listDiplomacy(a.founderId, a.id), []);
});

test('accepting or ending a relation while the other alliance disbands does not deadlock', async () => {
  for (const answer of [acceptRelation, endRelation]) {
    const [a, b] = [await alliance(), await alliance()];
    await proposeRelation(a.founderId, a.id, { targetAllianceId: b.id, kind: 'nap' });
    const [proposal] = await listDiplomacy(b.founderId, b.id);

    let release!: () => void;
    let locked!: () => void;
    const lockTaken = new Promise<void>((resolve) => (locked = resolve));
    // Disbanding A: lock the alliance, then delete it, which cascades to the relation.
    const disband = getDb().transaction(async (tx) => {
      await tx.select().from(alliances).where(eq(alliances.id, a.id)).for('update');
      locked();
      await new Promise<void>((resolve) => (release = resolve));
      await tx.delete(alliances).where(eq(alliances.id, a.id));
    });
    await lockTaken;
    const answered = rejects(answer(b.founderId, b.id, proposal!.id), /not found/i);
    await sleep(200);
    release();
    await Promise.all([disband, answered]);
  }
});
