/**
 * Seeds a full test alliance into the local dev database to judge how the alliance radar reads on
 * the map: 20 members who joined over time (early ones in the 3x3 start, later ones further out),
 * 1–3 colonies each, scanner levels 7–12. Rerunning reuses what exists.
 *
 * Run in the api container: `docker exec orions-frontier-api-1 npx tsx src/tools/dev-alliance.ts`
 * Log in as `radar01@dev.test` … `radar20@dev.test`, password `dev-radar-password`. The account
 * from ADMIN_EMAIL takes the last member's seat (an alliance holds 20), so the admin sees it too.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { required } from '@orions-frontier/shared';
import { closeDb, getDb, initDb } from '../lib/db/index.js';
import { stationBuildings } from '../lib/db/schema/station-buildings.js';
import { stations } from '../lib/db/schema/stations.js';
import { createRealtimeExecutionContext } from '../lib/game-execution-context.js';
import {
  acceptRequest,
  applyToAlliance,
  createAlliance,
  getMyAlliance,
  removeAllianceMember,
  touchAllianceCoverage,
} from '../services/alliance/index.js';
import { findUserByEmail, registerUser } from '../services/auth/index.js';
import { ensureSector } from '../services/map/index.js';
import { createStation } from '../services/station/index.js';

if (process.env['NODE_ENV'] === 'production') throw new Error('dev-alliance is for dev only');

const PASSWORD = 'dev-radar-password';
// Join order: the first six settled the start sectors, the rest arrived when only outer sectors had room.
const HOMES: [number, number][] = [
  [0, 0],
  [1, 0],
  [0, -1],
  [-1, 1],
  [1, 1],
  [-1, -1],
  [2, 0],
  [2, 1],
  [0, 2],
  [-2, 0],
  [1, -2],
  [2, -1],
  [-2, 1],
  [-1, 2],
  [3, 1],
  [3, -1],
  [2, 2],
  [-3, 0],
  [0, -3],
  [3, 0],
];
const NEIGHBOURS: [number, number][] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 1],
  [1, -1],
];

await initDb();
const db = getDb();
const context = createRealtimeExecutionContext();
const userIds: string[] = [];

for (const [i, [hx, hy]] of HOMES.entries()) {
  const n = String(i + 1).padStart(2, '0');
  const email = `radar${n}@dev.test`;
  const user =
    (await findUserByEmail(db, email)) ?? (await registerUser(`Radar${n}`, email, PASSWORD));
  userIds.push(user.id);

  const colonies = NEIGHBOURS.slice(i % 3, (i % 3) + 1 + (i % 3)).map(
    ([dx, dy]) => [hx + dx, hy + dy] as const
  );
  for (const [index, [sx, sy]] of [[hx, hy] as const, ...colonies].entries()) {
    const sectorId = await ensureSector(db, sx, sy, context);
    const name = index === 0 ? `Radar${n} Prime` : `Radar${n} Colony ${index}`;
    try {
      await createStation(user.id, { name, kind: 'bot', sectorId }, context);
    } catch (error) {
      console.warn(`${name}: ${String(error)}`); // a full sector: the member just has one station less
    }
  }
}

const [founderId, ...others] = userIds;
if (!founderId) throw new Error('no members');
const alliance = required(
  (await getMyAlliance(founderId)).alliance ??
    (await createAlliance(founderId, { tag: 'RDR', name: 'Radar Test' })).alliance,
  'test alliance'
);
const admin = process.env['ADMIN_EMAIL'] && (await findUserByEmail(db, process.env['ADMIN_EMAIL']));
const joining = admin ? [...others.slice(0, -1), admin.id] : others;
for (const userId of others.filter((id) => !joining.includes(id))) {
  if ((await getMyAlliance(userId)).alliance?.id === alliance.id) {
    await removeAllianceMember(founderId, alliance.id, userId);
  }
}
for (const userId of joining) {
  if ((await getMyAlliance(userId)).alliance) continue;
  await applyToAlliance(userId, alliance.id, '');
  const request = (await getMyAlliance(founderId)).requests.find((r) => r.userId === userId);
  if (request) await acceptRequest(founderId, request.id);
}

// Scanner levels 7–12, spread over the stations; the coverage bump refreshes the radar cache.
const owned = await db
  .select({ id: stations.id })
  .from(stations)
  .where(inArray(stations.userId, userIds));
for (const [index, { id }] of owned.entries()) {
  await db
    .update(stationBuildings)
    .set({ level: 7 + ((index * 5) % 6) })
    .where(and(eq(stationBuildings.stationId, id), eq(stationBuildings.buildingKey, 'scanner')));
}
await db.transaction((tx) => touchAllianceCoverage(tx, founderId));

console.log(
  `Alliance ${alliance.tag}: ${joining.length + 1} members, ${owned.length} test stations`
);
await closeDb();
