import { ONBOARDING_MISSIONS } from '@orions-frontier/game-config';
import {
  AppError,
  ErrorCode,
  onboardingMissionKeys,
  type AdminMissionState,
  type AdminPlayer,
  type AdminPlayerFilters,
  type AdminPlayerPage,
  type AdminPlayerSearch,
  type AdminPlayerSort,
} from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { addDays, utcDay } from '../../lib/utc-day.js';
import { getAllianceMemberships } from '../alliance/index.js';
import { listPlayersWithActivity } from '../auth/index.js';
import { listPlayersAttackedAroundLastVisit } from '../combat/index.js';
import { listClaimedMissionsPerPlayer } from '../onboarding/index.js';
import { listInfluence } from '../ranking/index.js';
import { computeBalancing, loadBalancing, type Balancing } from './balancing.js';
import { cached } from './cache.js';

const DAY_MS = 24 * 60 * 60 * 1_000;
/** Days of activity the panel shows; older ones are pruned. */
export const ACTIVITY_DAYS = 90;
const GONE_MS = 7 * DAY_MS;
const ATTACKED_WITHIN_DAYS = 7;
/** The whole chain is planned for one to two days (docs/onboarding.md). */
const STUCK_MS = 3 * DAY_MS;

/** A player with what searching and filtering need besides; never send it as it is. */
interface PlayerEntry {
  player: AdminPlayer;
  email: string;
  signedUpAt: Date;
  /** The signup if they never came back. */
  lastVisitAt: Date;
  lastActiveDay: string | null;
  /** The signup before the first claim. */
  lastClaimAt: Date;
  attackedAroundLastVisit: boolean;
}

/** The first mission not claimed yet, or why there is none. */
export function missionState(claimed: readonly string[], hidden: boolean): AdminMissionState {
  const current = ONBOARDING_MISSIONS.find((mission) => !claimed.includes(mission.key));
  if (!current) return 'finished';
  return hidden ? 'hidden' : current.key;
}

/**
 * All open and locked players, or one of them.
 * known-limit: computes every player with their Influence in memory; store the Influence and page in
 * SQL once there are thousands.
 */
async function loadPlayers(now: Date, userId?: string): Promise<PlayerEntry[]> {
  const db = getDb();
  const since = addDays(utcDay(now), 1 - ACTIVITY_DAYS);
  const [users, claims, influences, attacked] = await Promise.all([
    listPlayersWithActivity(db, since, userId),
    listClaimedMissionsPerPlayer(db, userId),
    listInfluence(db, userId ? [userId] : undefined),
    listPlayersAttackedAroundLastVisit(db, ATTACKED_WITHIN_DAYS),
  ]);
  const memberships = await getAllianceMemberships(
    db,
    users.map((user) => user.id)
  );
  const claimsOf = new Map(claims.map((row) => [row.userId, row]));
  const influenceOf = new Map(influences.map((row) => [row.userId, row]));
  const attackedIds = new Set(attacked);

  return users.flatMap((user) => {
    // The query leaves closed accounts out; this tells the type.
    if (user.status === 'inactive') return [];
    const empire = influenceOf.get(user.id);
    const progress = claimsOf.get(user.id);
    const player: AdminPlayer = {
      id: user.id,
      name: user.username,
      status: user.status,
      signedUpAt: user.createdAt.toISOString(),
      lastVisitAt: user.lastSeenAt?.toISOString() ?? null,
      activeDays: user.activeDays,
      influence: empire?.influence.total ?? null,
      stations: empire?.stationCount ?? 0,
      allianceTag: memberships.get(user.id)?.tag ?? null,
      mission: missionState(progress?.claimed ?? [], user.onboardingHiddenAt !== null),
    };
    return [
      {
        player,
        email: user.email,
        signedUpAt: user.createdAt,
        lastVisitAt: user.lastSeenAt ?? user.createdAt,
        lastActiveDay: user.lastActiveDay,
        lastClaimAt: progress?.lastClaimAt ?? user.createdAt,
        attackedAroundLastVisit: attackedIds.has(user.id),
      },
    ];
  });
}

const isGone = (entry: PlayerEntry, now: Date) =>
  now.getTime() - entry.lastVisitAt.getTime() > GONE_MS;

const SITUATIONS = {
  gone: isGone,
  stuck: ({ player, lastClaimAt }: PlayerEntry, now: Date) =>
    player.mission !== 'finished' &&
    player.mission !== 'hidden' &&
    now.getTime() - lastClaimAt.getTime() >= STUCK_MS,
  attacked: (entry: PlayerEntry, now: Date) => isGone(entry, now) && entry.attackedAroundLastVisit,
};

/** `balancing` is the computation of the trait's period, null without a trait. */
function matches(
  entry: PlayerEntry,
  filters: AdminPlayerFilters,
  now: Date,
  balancing: Balancing | null
): boolean {
  const { situation, signedUpWithin, signupWeek, activeWithin, mission, trait } = filters;
  const today = utcDay(now);
  const signupDay = utcDay(entry.signedUpAt);
  return (
    (!situation || SITUATIONS[situation](entry, now)) &&
    (!signedUpWithin || signupDay >= addDays(today, 1 - signedUpWithin)) &&
    (!signupWeek || (signupDay >= signupWeek && signupDay <= addDays(signupWeek, 6))) &&
    (!activeWithin || (entry.lastActiveDay ?? '') >= addDays(today, 1 - activeWithin)) &&
    (!mission || entry.player.mission === mission) &&
    (!trait || balancing?.playersWith(trait.key).has(entry.player.id) === true)
  );
}

const MISSION_ORDER: readonly AdminMissionState[] = [
  ...onboardingMissionKeys,
  'finished',
  'hidden',
];

const sortValue = (player: AdminPlayer, sort: AdminPlayerSort): string | number | null => {
  if (sort === 'mission') return MISSION_ORDER.indexOf(player.mission);
  if (sort === 'name') return player.name.toLowerCase();
  if (sort === 'allianceTag') return player.allianceTag?.toLowerCase() ?? null;
  return player[sort];
};

const compareValues = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);

/** Missing values come last either way; the id keeps equal ones in one order across pages. */
const comparePlayers = (sort: AdminPlayerSort, descending: boolean) => {
  return (a: AdminPlayer, b: AdminPlayer): number => {
    const [left, right] = [sortValue(a, sort), sortValue(b, sort)];
    if (left === null || right === null) {
      if (left !== right) return left === null ? 1 : -1;
      return compareValues(a.id, b.id);
    }
    return compareValues(left, right) * (descending ? -1 : 1) || compareValues(a.id, b.id);
  };
};

/** One page of the players that match; `entries` were loaded at `now`. */
function pageOf(
  entries: PlayerEntry[],
  { text, sort, descending, filters, limit, offset }: AdminPlayerSearch,
  now: Date,
  balancing: Balancing | null
): AdminPlayerPage {
  const wanted = text.toLowerCase();
  const hits = entries
    .filter(
      (entry) =>
        (entry.player.name.toLowerCase().includes(wanted) ||
          entry.email.toLowerCase().includes(wanted)) &&
        matches(entry, filters, now, balancing)
    )
    .map((entry) => entry.player)
    .sort(comparePlayers(sort, descending));
  return {
    computedAt: now.toISOString(),
    total: hits.length,
    players: hits.slice(offset, offset + limit),
  };
}

const loadAll = cached(async (_: 'all') => {
  const now = gameNow();
  return { now, entries: await loadPlayers(now) };
});

/** The next search loads the list anew. */
export const forgetPlayers = loadAll.clear;

/** Searches the list of at most five minutes ago, so paging and sorting stay cheap. */
export async function searchPlayers(search: AdminPlayerSearch): Promise<AdminPlayerPage> {
  const { trait } = search.filters;
  const [{ now, entries }, balancing] = await Promise.all([
    loadAll('all'),
    trait ? loadBalancing(trait.days) : null,
  ]);
  return pageOf(entries, search, now, balancing);
}

/** Search on fresh data at a given time. */
export const searchPlayersAt = async (search: AdminPlayerSearch, now: Date) => {
  const { trait } = search.filters;
  const balancing = trait ? await computeBalancing(trait.days, now) : null;
  return pageOf(await loadPlayers(now), search, now, balancing);
};

/** The head of a player's page, always fresh; 404 for bots, admins and closed accounts. */
export async function getPlayer(userId: string): Promise<AdminPlayer> {
  const [entry] = await loadPlayers(gameNow(), userId);
  if (!entry) throw new AppError(ErrorCode.NOT_FOUND, 'No such player');
  return entry.player;
}
