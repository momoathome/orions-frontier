import {
  adminBotGoals,
  BotProfileSchema,
  required,
  resourceKeys,
  type AdminWorld,
} from '@orions-frontier/shared';
import { getDb, type QueryDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { SETTLE_FAILURES_NEEDING_REPAIR } from '../../lib/settle-failures.js';
import { utcDay } from '../../lib/utc-day.js';
import { countBotsByProfileAndGoal } from '../bot/index.js';
import { countAttacksByDefender, countStationedGarrisons } from '../combat/index.js';
import { countStuckTrips, sumMiningLoads, sumWorkingMiners } from '../fleet/index.js';
import {
  countSectorsByInhabitant,
  countSectorsByStations,
  countSectorsPerWeek,
  countSpawnSlots,
} from '../map/index.js';
import { countStuckWorldMissions } from '../missions/index.js';
import { countActiveStations, countDestroyedStations } from '../station/index.js';
import { cached } from './cache.js';
import { lastWeeks, sumOf } from './sums.js';
import {
  loadAssignedShips,
  loadFlightLegs,
  loadMinedOut,
  loadObjects,
  recordOf,
} from './universe.js';

async function loadSectors(db: QueryDb, now: Date): Promise<AdminWorld['sectors']> {
  const weeks = lastWeeks(utcDay(now));
  const [inhabitants, perWeek, slots, held] = await Promise.all([
    countSectorsByInhabitant(db),
    countSectorsPerWeek(db, new Date(required(weeks[0], 'first week'))),
    countSpawnSlots(db),
    countSectorsByStations(db),
  ]);
  const most = Math.max(0, ...held.map((row) => row.stations));
  return {
    inhabitants,
    unlocked: weeks.map((week) => ({
      week,
      sectors: perWeek.find((row) => row.week === week)?.sectors ?? 0,
    })),
    slots,
    byStations: Array.from({ length: most + 1 }, (_, stations) => ({
      stations,
      sectors: held.find((row) => row.stations === stations)?.sectors ?? 0,
    })),
  };
}

async function loadStations(db: QueryDb): Promise<AdminWorld['stations']> {
  const [active, destroyed, attacked, garrisons] = await Promise.all([
    countActiveStations(db),
    countDestroyedStations(db),
    countAttacksByDefender(db),
    countStationedGarrisons(db),
  ]);
  return { active, destroyed, attacked, garrisons };
}

async function loadBots(db: QueryDb): Promise<AdminWorld['bots']> {
  const rows = await countBotsByProfileAndGoal(db);
  const countOf = (matching: typeof rows) => sumOf(matching, (row) => row.bots);
  return {
    total: countOf(rows),
    profiles: recordOf(BotProfileSchema.options, (profile) =>
      countOf(rows.filter((row) => row.profile === profile))
    ),
    goals: recordOf(adminBotGoals, (goal) =>
      countOf(rows.filter((row) => (row.goal ?? 'none') === goal))
    ),
  };
}

/** Flights with at least that many failed settlements in a row. */
async function countFailing(db: QueryDb, minFailures: number) {
  const [trips, missions] = await Promise.all([
    countStuckTrips(db, minFailures),
    countStuckWorldMissions(db, minFailures),
  ]);
  return trips + missions;
}

export async function computeWorld(now: Date): Promise<AdminWorld> {
  const db = getDb();
  const [
    flights,
    objects,
    minedOut,
    assigned,
    working,
    loads,
    sectors,
    stations,
    bots,
    failing,
    needRepair,
  ] = await Promise.all([
    loadFlightLegs(db, now),
    loadObjects(db),
    loadMinedOut(db),
    loadAssignedShips(db),
    sumWorkingMiners(db, now),
    sumMiningLoads(db),
    loadSectors(db, now),
    loadStations(db),
    loadBots(db),
    countFailing(db, 1),
    countFailing(db, SETTLE_FAILURES_NEEDING_REPAIR),
  ]);
  return {
    computedAt: now.toISOString(),
    flights,
    asteroids: { sizes: objects.sizes, total: objects.total, minedOut: minedOut.asteroid },
    salvage: objects.salvage,
    miners: {
      ...assigned,
      phases: { out: flights.mining.out.ships, working, back: flights.mining.back.ships },
      loads: recordOf(resourceKeys, (key) => {
        const load = loads.find((row) => row.resourceKey === key);
        return { players: load?.players ?? 0, bots: load?.bots ?? 0 };
      }),
    },
    sectors,
    stations,
    bots,
    problems: { failing, needRepair },
  };
}

const loadWorld = cached((_: 'all') => computeWorld(gameNow()));
export const getWorld = () => loadWorld('all');
