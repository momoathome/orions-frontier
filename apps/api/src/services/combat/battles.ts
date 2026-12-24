import { BATTLE_SCENE, fleetSizeClass } from '@orions-frontier/game-config';
import { required, type FleetSizeClass, type VisibleBattle } from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { getSharingScope } from '../alliance/index.js';
import { isPointVisible, type ChunkRange } from '../map/index.js';
import { getUserScannerCoverages } from '../station/index.js';
import { toReports } from './combat.js';
import { listBattlesInChunks } from './repositories/combat-missions.js';

/** Clients poll and queue waves, so a battle stays listed a little longer than its scene plays. */
const LISTED_MS = (BATTLE_SCENE.MAX_SECONDS + 15) * 1_000;

type BattleRow = Awaited<ReturnType<typeof listBattlesInChunks>>[number];

const total = (ships: Record<string, number> | null | undefined) =>
  Object.values(ships ?? {}).reduce((sum, amount) => sum + amount, 0);
const sizeOf = (ships: number): FleetSizeClass | null => (ships > 0 ? fleetSizeClass(ships) : null);

const BEARING_STEP = Math.PI / 4;

/** All an outsider's scanner shows: where, who won, rough sizes and direction, never types, names or counts. */
function toContact({ mission, attacker, defender, arrivesAt }: BattleRow): VisibleBattle {
  const bearing = Math.atan2(attacker.y - defender.y, attacker.x - defender.x);
  const docked = total(mission.scouting?.dockedShips);
  return {
    kind: 'contact',
    id: mission.id,
    stationId: mission.defenderStationId,
    x: defender.x,
    y: defender.y,
    arrivesAt: arrivesAt.toISOString(),
    returnTripId: mission.returnTripId,
    bearing: Math.round(bearing / BEARING_STEP) * BEARING_STEP,
    winner: required(mission.winner, 'battle winner'),
    stationDestroyed: mission.stationDestroyed,
    attackers: {
      before: sizeOf(mission.attackerAmount),
      after: sizeOf(mission.attackerAmount - mission.attackerLosses),
    },
    defenders: { before: sizeOf(docked), after: sizeOf(docked - mission.defenderLosses) },
  };
}

/**
 * Battles just fought in view, for the map to play. Whoever may read the report gets exactly that
 * report; everyone else needs the station inside their scanner and gets an anonymous contact.
 */
export async function getVisibleBattles(
  range: ChunkRange,
  userId: string,
  now: Date,
  scannerBypass = false
): Promise<VisibleBattle[]> {
  const db = getDb();
  const rows = await listBattlesInChunks(db, range, new Date(now.getTime() - LISTED_MS));
  if (rows.length === 0) return [];
  const [scope, coverages] = await Promise.all([
    getSharingScope(db, userId),
    getUserScannerCoverages(userId, db),
  ]);
  const members = new Set(scope?.memberIds);
  // The same rule as `listCombatMissionsByUser`: own battles, and the alliance's since joining.
  const mayRead = ({ mission, defenderUserId }: BattleRow) =>
    [mission.userId, defenderUserId].includes(userId) ||
    (scope !== null &&
      mission.createdAt >= scope.since &&
      (members.has(mission.userId) || members.has(defenderUserId)));

  const readable = rows.filter(mayRead);
  const reports = await toReports(db, readable, userId, scope?.memberIds ?? []);
  const reportById = new Map(reports.map((report) => [report.id, report]));
  return rows.flatMap((row): VisibleBattle[] => {
    const report = reportById.get(row.mission.id);
    if (report) return [{ kind: 'report', report }];
    return scannerBypass || isPointVisible(coverages, row.defender) ? [toContact(row)] : [];
  });
}
