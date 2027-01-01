import type { AwayReport, LogbookEntryType, ResourceMap } from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { findUserById } from '../auth/index.js';
import { sumArrivedCargo } from '../fleet/index.js';
import { getLogbookOfPeriod } from '../logbook/index.js';

/** What needs the player or moved them forward; the rest stays in the logbook. */
const REPORTED: LogbookEntryType[] = [
  'combat_defended',
  'combat_resolved',
  'building_completed',
  'defense_completed',
  'spacecraft_completed',
  'research_completed',
  'world_mission_completed',
  'colony_established',
  'queue_job_dropped',
  'storage_full',
  'station_changed_by_operator',
  'operator_grant',
  'flight_ended_by_operator',
];

// known-limit: older entries of a very long absence are only in the logbook; page them if players
// miss some.
const MAX_ENTRIES = 200;

const add = (map: ResourceMap, key: keyof ResourceMap, amount: number) => {
  map[key] = (map[key] ?? 0) + amount;
};

/** Sums up the latest absence, or null if there was none or nothing happened in it. */
export async function getAwayReport(userId: string): Promise<AwayReport | null> {
  const user = await findUserById(userId);
  if (!user?.awaySince || !user.awayUntil) return null;
  const period = { since: user.awaySince, until: user.awayUntil };
  const db = getDb();
  const [stored, lostRows, entries] = await Promise.all([
    sumArrivedCargo(db, userId, period, 'cargoManifest', ['mining_return', 'combat_return']),
    // Freighters lose cargo too when it does not fit back into their home storage.
    sumArrivedCargo(db, userId, period, 'cargoLost', [
      'mining_return',
      'combat_return',
      'transport_return',
      'relocate',
    ]),
    getLogbookOfPeriod(userId, period, REPORTED, MAX_ENTRIES),
  ]);

  const delivered: ResourceMap = {};
  const looted: ResourceMap = {};
  for (const row of stored) {
    add(row.purpose === 'combat_return' ? looted : delivered, row.resourceKey, row.amount);
  }
  const lostAt = new Map<string, ResourceMap>();
  for (const row of lostRows) {
    const resources = lostAt.get(row.stationId) ?? {};
    add(resources, row.resourceKey, row.amount);
    lostAt.set(row.stationId, resources);
  }
  const total = (map: ResourceMap) => Object.values(map).reduce((sum, amount) => sum + amount, 0);
  const lost = [...lostAt]
    .map(([stationId, resources]) => ({ stationId, resources }))
    .sort((a, b) => total(b.resources) - total(a.resources));

  if (total(delivered) + total(looted) === 0 && lost.length === 0 && entries.length === 0) {
    return null;
  }
  return {
    since: period.since.toISOString(),
    until: period.until.toISOString(),
    delivered,
    looted,
    lost,
    entries,
  };
}
