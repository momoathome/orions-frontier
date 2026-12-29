import { ONBOARDING_MISSIONS } from '@orions-frontier/game-config';
import type {
  AdminMissionFigure,
  AdminOverview,
  AdminPeriod,
  Comparison,
} from '@orions-frontier/shared';
import { getDb, type QueryDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { SETTLE_FAILURES_NEEDING_REPAIR } from '../../lib/settle-failures.js';
import { addDays, utcDay } from '../../lib/utc-day.js';
import {
  countActivePlayers,
  countClosedPlayers,
  countSignupsPerDay,
  listOpenSignups,
  findFirstCountedDay,
  listReturningPlayers,
  sumActivePlayersPerDay,
} from '../auth/index.js';
import { countStuckTrips, listStuckTrips } from '../fleet/index.js';
import { countAsteroidsByMiner, countSectorsByInhabitant } from '../map/index.js';
import { countStuckWorldMissions, listStuckWorldMissions } from '../missions/index.js';
import { countClaimsPerMission, listClaimedMissionsPerPlayer } from '../onboarding/index.js';
import { cached } from './cache.js';
import { getFeedback } from './feedback.js';
import { missionState } from './players.js';
import { flightKindOf, loadFlights } from './universe.js';

const RETURN_WEEKS = 13;
const STUCK_SHOWN = 20;
const FEEDBACK_SHOWN = 5;

/** Days from `from` to `to`, both included. */
const daysBetween = (from: string, to: string): string[] => {
  const days = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
};

const sumOf = <T>(items: T[], value: (item: T) => number) =>
  items.reduce((sum, item) => sum + value(item), 0);

/** Monday of the day's week. */
const mondayOf = (day: string) => addDays(day, -((new Date(day).getUTCDay() + 6) % 7));

/** Each figure for today and `days - 1` days before it, and for the same number of days before those. */
async function loadKeyFigures(
  db: QueryDb,
  days: number,
  today: string,
  firstCountedDay: string | null
): Promise<AdminOverview['keyFigures']> {
  const compare = async (
    length: number,
    count: (from: string, to: string) => Promise<number>
  ): Promise<Comparison> => {
    const from = addDays(today, 1 - length);
    const previousFrom = addDays(from, -length);
    const covered = firstCountedDay !== null && firstCountedDay <= previousFrom;
    const [value, previous] = await Promise.all([
      count(from, today),
      covered ? count(previousFrom, addDays(from, -1)) : null,
    ]);
    return { value, previous };
  };
  const signups = async (from: string, to: string) =>
    sumOf(await countSignupsPerDay(db, from, to), (row) => row.players);
  const active = async (from: string, to: string) =>
    sumOf(await sumActivePlayersPerDay(db, from, to), (row) => row.players);
  const [newPlayers, activeToday, activeIn7Days, closedAccounts] = await Promise.all([
    compare(days, signups),
    compare(1, active),
    compare(7, (from, to) => countActivePlayers(db, from, to)),
    compare(days, (from, to) => countClosedPlayers(db, from, to)),
  ]);
  return { newPlayers, activeToday, activeIn7Days, closedAccounts };
}

/** Days before counting began are unknown, later ones without a row had no players. */
async function loadActivePerDay(
  db: QueryDb,
  days: number,
  today: string,
  firstCountedDay: string | null
): Promise<AdminOverview['activePerDay']> {
  const from = addDays(today, 1 - days);
  const rows = await sumActivePlayersPerDay(db, from, today);
  const counted = new Map(rows.map((row) => [row.day, row.players]));
  return daysBetween(from, today).map((day) => ({
    day,
    players: firstCountedDay !== null && day >= firstCountedDay ? (counted.get(day) ?? 0) : null,
  }));
}

/** Per signup week, how many came back exactly 1, 7 and 30 days after they signed up. */
async function loadReturnRate(
  db: QueryDb,
  today: string,
  firstCountedDay: string | null
): Promise<AdminOverview['returnRate']> {
  const firstWeek = addDays(mondayOf(today), -7 * (RETURN_WEEKS - 1));
  const [signups, returns] = await Promise.all([
    countSignupsPerDay(db, firstWeek, today),
    listReturningPlayers(db, firstWeek),
  ]);
  const signedUp = new Map(signups.map((row) => [row.day, row.players]));
  const active = new Map(returns.map((row) => [`${row.signupDay} ${row.day}`, row.players]));

  return Array.from({ length: RETURN_WEEKS }, (_, index) => {
    const week = addDays(firstWeek, 7 * index);
    const signupDays = daysBetween(week, addDays(week, 6));
    const rate = (after: number) => {
      // The target day must be over, and counted in full: the first counted day began halfway.
      const judged = signupDays.filter((day) => {
        const target = addDays(day, after);
        return target < today && firstCountedDay !== null && target > firstCountedDay;
      });
      return {
        players: sumOf(judged, (day) => signedUp.get(day) ?? 0),
        active: sumOf(judged, (day) => active.get(`${day} ${addDays(day, after)}`) ?? 0),
      };
    };
    return {
      week,
      signups: sumOf(signupDays, (day) => signedUp.get(day) ?? 0),
      day1: rate(1),
      day7: rate(7),
      day30: rate(30),
    };
  }).reverse();
}

/** The mission that loses the most players compared with the step before; the earliest on a tie. */
function biggestLoss(players: number, steps: AdminMissionFigure[]) {
  let before = players;
  let worst: { key: AdminMissionFigure['key']; lost: number } | null = null;
  for (const { key, done, skipped, unknown } of steps) {
    const reached = done + skipped + unknown;
    const lost = before - reached;
    if (lost > (worst?.lost ?? 0)) worst = { key, lost };
    before = reached;
  }
  return worst?.key ?? null;
}

async function loadMissions(
  db: QueryDb,
  days: number,
  today: string
): Promise<AdminOverview['missions']> {
  const from = addDays(today, 1 - days);
  const [signups, claims, claimed] = await Promise.all([
    listOpenSignups(db, from, today),
    countClaimsPerMission(db, from, today),
    listClaimedMissionsPerPlayer(db),
  ]);
  const claimedBy = new Map(claimed.map((row) => [row.userId, row.claimed]));
  // The same rule as in the player list, so a mission opens as many players as it says.
  const states = signups.map(({ id, hidden }) => missionState(claimedBy.get(id) ?? [], hidden));
  const players = signups.length;
  const steps = ONBOARDING_MISSIONS.map(({ key, optional = false }): AdminMissionFigure => {
    const row = claims.find((claim) => claim.missionKey === key);
    const unrecorded = row?.unrecorded ?? 0;
    return {
      key,
      optional,
      // Only optional missions can be skipped, so an old claim of another one was done.
      done: (row?.done ?? 0) + (optional ? 0 : unrecorded),
      skipped: row?.skipped ?? 0,
      unknown: optional ? unrecorded : 0,
      medianSeconds: row?.medianSeconds ?? null,
      current: states.filter((state) => state === key).length,
    };
  });
  return { players, steps, biggestLoss: biggestLoss(players, steps) };
}

/** Flights that need a repair by hand, longest due first. */
async function loadAttention(db: QueryDb): Promise<AdminOverview['attention']> {
  const minFailures = SETTLE_FAILURES_NEEDING_REPAIR;
  const [tripCount, missionCount, trips, missions] = await Promise.all([
    countStuckTrips(db, minFailures),
    countStuckWorldMissions(db, minFailures),
    listStuckTrips(db, minFailures, STUCK_SHOWN),
    listStuckWorldMissions(db, minFailures, STUCK_SHOWN),
  ]);
  const stuck = [
    ...trips.map(({ purpose, ...row }) => ({ ...row, kind: flightKindOf(purpose) })),
    ...missions.map(({ missionType: kind, ...row }) => ({ ...row, kind })),
  ].sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  return {
    count: tripCount + missionCount,
    oldest: stuck.slice(0, STUCK_SHOWN).map((row) => ({ ...row, dueAt: row.dueAt.toISOString() })),
  };
}

/** Everything that may be five minutes old. */
export async function computeOverview(
  days: AdminPeriod,
  now: Date
): Promise<Omit<AdminOverview, 'openFeedback'>> {
  const db = getDb();
  const today = utcDay(now);
  const firstCountedDay = await findFirstCountedDay(db);
  const [keyFigures, activePerDay, returnRate, missions, flights, asteroids, sectors, attention] =
    await Promise.all([
      loadKeyFigures(db, days, today, firstCountedDay),
      loadActivePerDay(db, days, today, firstCountedDay),
      loadReturnRate(db, today, firstCountedDay),
      loadMissions(db, days, today),
      loadFlights(db, now),
      countAsteroidsByMiner(db),
      countSectorsByInhabitant(db),
      loadAttention(db),
    ]);
  return {
    computedAt: now.toISOString(),
    days,
    firstCountedDay,
    keyFigures,
    activePerDay,
    returnRate,
    missions,
    universe: { flights, asteroids, sectors },
    attention,
  };
}

const loadOverview = cached((days: AdminPeriod) => computeOverview(days, gameNow()));

/** The feedback is always fresh, so a message marked as done disappears at once. */
export async function getOverview(days: AdminPeriod): Promise<AdminOverview> {
  const [overview, openFeedback] = await Promise.all([
    loadOverview(days),
    getFeedback({ state: 'open', limit: FEEDBACK_SHOWN, offset: 0 }),
  ]);
  return { ...overview, openFeedback };
}
