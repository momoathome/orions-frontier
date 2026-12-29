import { resourceKeys, type DailyTotals } from '@orions-frontier/shared';
import { getDb, type QueryDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { utcDay } from '../../lib/utc-day.js';
import { countOpenAccounts } from '../auth/index.js';
import { countStationedGarrisons } from '../combat/index.js';
import { countSectorsByInhabitant, countSpawnSlots } from '../map/index.js';
import { countActiveStations, sumStationResources } from '../station/index.js';
import { computeBalancing } from './balancing.js';
import { hasDailyStats, insertDailyStats } from './repositories/daily-stats.js';
import {
  addShares,
  loadAssignedShips,
  loadFlights,
  loadMinedOut,
  loadObjects,
  recordOf,
  SALVAGE_KINDS,
} from './universe.js';

async function loadDailyTotals(db: QueryDb, now: Date): Promise<DailyTotals> {
  // Whole days only: the row is mostly written right after midnight, but not always.
  const endOfYesterday = new Date(Date.parse(utcDay(now)) - 1);
  const [
    accounts,
    stations,
    flights,
    resources,
    objects,
    sectors,
    slots,
    minedOut,
    assigned,
    garrisons,
    { answer: balancing },
  ] = await Promise.all([
    countOpenAccounts(db),
    countActiveStations(db),
    loadFlights(db, now),
    sumStationResources(db),
    loadObjects(db),
    countSectorsByInhabitant(db),
    countSpawnSlots(db),
    loadMinedOut(db),
    loadAssignedShips(db),
    countStationedGarrisons(db),
    computeBalancing(7, endOfYesterday),
  ]);
  return {
    accounts,
    stations,
    flights,
    resources: recordOf(resourceKeys, (key) => {
      const held = resources.find((row) => row.resourceKey === key);
      return { players: held?.players ?? 0, bots: held?.bots ?? 0 };
    }),
    asteroids: objects.total,
    salvage: recordOf(SALVAGE_KINDS, (kind) => objects.salvage[kind].total),
    sectors,
    slots,
    minedOut,
    miners: addShares(assigned.onAsteroids, assigned.onSalvage),
    garrisons,
    balancing: {
      players: balancing.players,
      bots: balancing.bots,
      afterAttack: balancing.afterAttack,
    },
  };
}

/** Stores the state of the world once per UTC day; every later run that day changes nothing. */
export async function recordDailyStats(now = gameNow()): Promise<void> {
  const db = getDb();
  const day = utcDay(now);
  if (await hasDailyStats(db, day)) return;
  await insertDailyStats(db, { day, totals: await loadDailyTotals(db, now), createdAt: now });
}
