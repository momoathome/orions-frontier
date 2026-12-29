import { AsteroidKindSchema, resourceKeys, type DailyTotals } from '@orions-frontier/shared';
import { getDb, type QueryDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { utcDay } from '../../lib/utc-day.js';
import { countOpenAccounts } from '../auth/index.js';
import {
  countAsteroidsByMiner,
  countSalvageByKind,
  countSectorsByInhabitant,
  countSpawnSlots,
  sumAsteroidUnits,
  sumMinedOutByKind,
} from '../map/index.js';
import { countActiveStations, sumStationResources } from '../station/index.js';
import { computeBalancing } from './balancing.js';
import { hasDailyStats, insertDailyStats } from './repositories/daily-stats.js';
import { loadFlights, recordOf } from './universe.js';

const SALVAGE_KINDS = AsteroidKindSchema.exclude(['asteroid']).options;

async function loadDailyTotals(db: QueryDb, now: Date): Promise<DailyTotals> {
  // Whole days only: the row is mostly written right after midnight, but not always.
  const endOfYesterday = new Date(Date.parse(utcDay(now)) - 1);
  const [
    accounts,
    stations,
    flights,
    resources,
    asteroids,
    units,
    salvage,
    sectors,
    slots,
    minedOut,
    { answer: balancing },
  ] = await Promise.all([
    countOpenAccounts(db),
    countActiveStations(db),
    loadFlights(db, now),
    sumStationResources(db),
    countAsteroidsByMiner(db),
    sumAsteroidUnits(db),
    countSalvageByKind(db),
    countSectorsByInhabitant(db),
    countSpawnSlots(db),
    sumMinedOutByKind(db),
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
    asteroids: { ...asteroids, ...units },
    salvage: recordOf(
      SALVAGE_KINDS,
      (kind) => salvage.find((row) => row.kind === kind)?.objects ?? 0
    ),
    sectors,
    slots,
    minedOut: recordOf(AsteroidKindSchema.options, (kind) => {
      const gone = minedOut.find((row) => row.kind === kind);
      return { asteroids: gone?.asteroids ?? 0, units: gone?.units ?? 0 };
    }),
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
