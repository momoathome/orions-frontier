/**
 * Seeds the one test account for checks in the local dev database: a home station and a colony
 * next door, Colony Logistics and Cargo Compression, a level 7 shipyard, a Dock that holds them, Couriers, Haulers,
 * Merlins, a Settler and stock to ship. Kyber Crystal and Astatine stay unresearched, as for a
 * mid-game player. Rerunning reuses the account and tops everything up again.
 *
 * Run: `docker exec -w /app/apps/api orions-frontier-api-1 npx tsx src/tools/dev-tester.ts`
 * Log in as `tester@dev.test`, password `dev-tester-password`.
 */
import { and, eq, sql } from 'drizzle-orm';
import { entriesOf, required, type ResourceMap } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../lib/db/index.js';
import { sectors } from '../lib/db/schema/sectors.js';
import { stationBuildings } from '../lib/db/schema/station-buildings.js';
import { stationResources } from '../lib/db/schema/station-resources.js';
import { stationSpacecrafts } from '../lib/db/schema/station-spacecrafts.js';
import { stations } from '../lib/db/schema/stations.js';
import { userResearch } from '../lib/db/schema/user-research.js';
import { createRealtimeExecutionContext } from '../lib/game-execution-context.js';
import { findUserByEmail, registerUser } from '../services/auth/index.js';
import { ensureSector } from '../services/map/index.js';
import { createStation } from '../services/station/index.js';

if (process.env['NODE_ENV'] === 'production') throw new Error('dev-tester is for dev only');

const EMAIL = 'tester@dev.test';
const PASSWORD = 'dev-tester-password';
const RESEARCH = {
  long_range_survey: 1,
  ion_propulsion: 2,
  colony_logistics: 1,
  cargo_compression: 2,
};
const BUILDINGS = { core: 5, shipyard: 7, dock: 3 };
const SHIPS = { courier: 4, hauler: 2, merlin: 10, settler: 1 };
const STOCK: ResourceMap = { carbon: 3_000, titanium: 2_500, hydrogenium: 1_500 };

await initDb();
const db = getDb();
const context = createRealtimeExecutionContext();
const user = (await findUserByEmail(db, EMAIL)) ?? (await registerUser('Tester', EMAIL, PASSWORD));

const active = () =>
  db
    .select()
    .from(stations)
    .where(eq(stations.userId, user.id))
    .then((rows) => rows.filter((row) => !row.destroyedAt));
if ((await active()).length === 0) await createStation(user.id, { name: 'Tester Prime' }, context);
const home = required((await active())[0], 'home station');
// The colony goes into the sector east of home; a rerun finds it there again.
const [sector] = await db.select().from(sectors).where(eq(sectors.id, home.sectorId));
const { sectorX, sectorY } = required(sector, 'home sector');
const east = await ensureSector(db, sectorX + 1, sectorY, context);
await createStation(user.id, { name: 'Tester Colony', kind: 'bot', sectorId: east }, context);

await db
  .insert(userResearch)
  .values(
    Object.entries(RESEARCH).map(([technologyKey, level]) => ({
      userId: user.id,
      technologyKey,
      level,
    }))
  )
  .onConflictDoUpdate({
    target: [userResearch.userId, userResearch.technologyKey],
    set: { level: sql`excluded.level` },
  });

const owned = await active();
for (const station of owned) {
  for (const [buildingKey, level] of Object.entries(BUILDINGS)) {
    await db
      .update(stationBuildings)
      .set({ level })
      .where(
        and(
          eq(stationBuildings.stationId, station.id),
          eq(stationBuildings.buildingKey, buildingKey)
        )
      );
  }
}
// Freighters, fighters and stock at home; the colony starts nearly empty, so cargo has room to land.
for (const [spacecraftKey, amount] of Object.entries(SHIPS)) {
  await db
    .insert(stationSpacecrafts)
    .values({ stationId: home.id, spacecraftKey, amount })
    .onConflictDoUpdate({
      target: [stationSpacecrafts.stationId, stationSpacecrafts.spacecraftKey],
      set: { amount },
    });
}
for (const [resourceKey, amount] of entriesOf(STOCK)) {
  await db
    .insert(stationResources)
    .values({ stationId: home.id, resourceKey, amount })
    .onConflictDoUpdate({
      target: [stationResources.stationId, stationResources.resourceKey],
      set: { amount },
    });
}

console.log(`${EMAIL}: ${owned.map((station) => station.name).join(', ')}`);
await closeDb();
