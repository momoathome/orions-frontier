import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, afterEach, before, test } from 'node:test';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { stationIntegrity } from '@orions-frontier/game-config';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { queuedJobs } from '../../src/lib/db/schema/queued-jobs.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { stations } from '../../src/lib/db/schema/stations.js';
import { userResearch } from '../../src/lib/db/schema/user-research.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  setTestBuildingLevel,
} from '../helpers/fixtures.js';

const MIGRATION = readFileSync(
  new URL('../../src/lib/db/migrations/0065_siege.sql', import.meta.url),
  'utf8'
).split('--> statement-breakpoint');

/** Takes the migration back, so that it runs on the schema from before it. */
const BEFORE = [
  'ALTER TABLE station_buildings DROP peak_level, DROP damage, DROP damaged_at',
  `ALTER TABLE stations DROP defense_damage, DROP defense_damaged_at,
    ADD integrity integer NOT NULL DEFAULT 100,
    ADD integrity_updated_at timestamp NOT NULL DEFAULT now()`,
  `ALTER TABLE combat_missions DROP bomb_target, DROP levels_lost, DROP leftover_damage,
    DROP bombers_shot_down, DROP core_protected`,
  'ALTER TABLE asteroid_assignments DROP waiting_amount',
  'ALTER TABLE transport_routes DROP waiting',
];

const userIds: string[] = [];
let sectorId = '';

before(async () => {
  await runMigrations();
  await initDb();
  sectorId = (await createTestSector()).id;
});

afterEach(() => deleteTestData({ userIds: userIds.splice(0) }));

after(async () => {
  await deleteTestData({ sectorIds: [sectorId] });
  await closeDb();
});

class Rollback extends Error {}

test('a damaged station starts at 100 %, and Point Defense takes over the old research', async () => {
  const [done, running, queued] = [
    await createTestUser(),
    await createTestUser(),
    await createTestUser(),
  ];
  userIds.push(done.id, running.id, queued.id);
  const station = await createTestStation({ userId: queued.id, sectorId, name: 'Damaged' });
  await setTestBuildingLevel(station.id, 'dock', 8);
  const completesAt = new Date('2030-01-01T10:00:00.000Z');
  const paid = [{ resourceKey: 'carbon' as const, amount: 500 }];

  await assert.rejects(
    getDb().transaction(async (tx) => {
      for (const statement of BEFORE) await tx.execute(sql.raw(statement));
      await tx.execute(sql`update stations set integrity = 7 where id = ${station.id}`);
      const old = sql`'structural_reinforcement'`;
      await tx.insert(userResearch).values([
        { userId: done.id, technologyKey: sql`${old}`, level: 1 },
        { userId: running.id, technologyKey: sql`${old}`, level: 0, completesAt, paidCost: paid },
      ]);
      await tx.insert(queuedJobs).values({
        userId: queued.id,
        stationId: station.id,
        kind: 'research',
        key: sql`${old}`,
        targetLevel: 1,
        paidCost: paid,
      });

      for (const statement of MIGRATION) await tx.execute(sql.raw(statement));

      // The schema export selects every column by name.
      const [row] = await tx.select().from(stations).where(eq(stations.id, station.id));
      assert.deepEqual([row?.defenseDamage, row?.defenseDamagedAt], [0, null]);
      const columns = await tx.execute(
        sql`select 1 from information_schema.columns
          where table_name = 'stations' and column_name like 'integrity%'`
      );
      assert.equal(columns.length, 0);
      const buildings = await tx
        .select()
        .from(stationBuildings)
        .where(eq(stationBuildings.stationId, station.id));
      assert.equal(stationIntegrity(buildings), 100);
      assert.ok(buildings.every((b) => b.peakLevel === b.level && b.damage === 0));

      const research = await tx
        .select()
        .from(userResearch)
        .where(
          and(
            inArray(userResearch.userId, [done.id, running.id]),
            eq(userResearch.technologyKey, 'point_defense')
          )
        );
      const of = (userId: string) => research.find((entry) => entry.userId === userId);
      assert.deepEqual([of(done.id)?.level, of(done.id)?.completesAt], [1, null]);
      assert.deepEqual([of(running.id)?.level, of(running.id)?.completesAt], [0, completesAt]);
      assert.deepEqual(of(running.id)?.paidCost, paid);
      const [job] = await tx.select().from(queuedJobs).where(eq(queuedJobs.userId, queued.id));
      assert.deepEqual([job?.key, job?.targetLevel, job?.paidCost], ['point_defense', 1, paid]);
      throw new Rollback();
    }),
    Rollback
  );
});
