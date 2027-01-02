/**
 * GB-16 – Conflict intelligence: hostility, target estimation, and reserve.
 *
 * Pure conflict logic used by raid/retaliate decisions (GB-17+).
 * No generators, no steps, no database queries — only math on already-loaded data.
 */
import type { CombatReport, StationVisualProfile } from '@orions-frontier/shared';
import {
  calculateHangarCapacity,
  requireSpacecraft,
  researchModifiers,
} from '@orions-frontier/game-config';
import { estimateDefenseScore } from '../combat/index.js';
import type { BotProfile } from '../../lib/db/schema/bot-controllers.js';
import type { GoalBotState } from './goal-state.js';
import { PROFILE_PARAMS } from './profiles.js';

// ---------------------------------------------------------------------------
// Hostility
// ---------------------------------------------------------------------------

/** Thresholds from GB-16. */
const HOSTILITY_RIVAL = 30;
const HOSTILITY_HOSTILE = 60;

/** Points per incoming attack. */
const HOSTILITY_PER_ATTACK = 15;
/** Points deducted per successful retaliation. */
const HOSTILITY_RETALIATION_REDUCTION = 20;
/** Decay per 24 hours without any combat activity. */
const HOSTILITY_DAILY_DECAY = 5;

/**
 * Calculate account-wide hostility score (0–100) from combat reports.
 *
 * @param userId   The bot's user id to determine attacker/defender role.
 * @param reports  All combat reports visible to this user.
 * @param now      Current timestamp for decay calculation.
 */
export function calculateHostility(
  userId: string,
  reports: CombatReport[],
  now: Date,
  opponentId?: string
): number {
  let score = 0;
  let lastActivity: number | null = null;

  for (const report of reports) {
    const reportOpponent =
      report.attackerUserId === userId
        ? report.defenderUserId
        : report.defenderUserId === userId
          ? report.attackerUserId
          : null;
    if (reportOpponent === null || (opponentId !== undefined && reportOpponent !== opponentId)) {
      continue;
    }
    const createdAt = new Date(report.createdAt).getTime();

    if (report.defenderUserId === userId) {
      // Incoming attack
      score += HOSTILITY_PER_ATTACK + Math.min(30, report.defenderLosses * 2);
      if (lastActivity === null || createdAt > lastActivity) lastActivity = createdAt;
    } else if (report.attackerUserId === userId && report.winner === 'attacker') {
      // Successful retaliation — reduces hostility
      score -= HOSTILITY_RETALIATION_REDUCTION;
      if (lastActivity === null || createdAt > lastActivity) lastActivity = createdAt;
    } else if (report.attackerUserId === userId) {
      score += Math.min(20, report.attackerLosses * 2);
      if (lastActivity === null || createdAt > lastActivity) lastActivity = createdAt;
    }
  }

  // Decay: subtract for each full 24h since last activity
  if (lastActivity !== null) {
    const hoursSinceActivity = (now.getTime() - lastActivity) / 3_600_000;
    const fullDays = Math.floor(hoursSinceActivity / 24);
    score -= fullDays * HOSTILITY_DAILY_DECAY;
  }

  return Math.max(0, Math.min(100, score));
}

// ---------------------------------------------------------------------------
// Target defense estimation (public data only)
// ---------------------------------------------------------------------------

// The estimate lives in `combat`, where the attack forecast for players uses it too.
export { estimateDefenseScore };

/** Warships one order brings while an attack is on its way; attackers reckon with the same. */
export const EMERGENCY_BATCH = 10;

/** Upper end of the fighters behind each visible military traffic tier; the last one is open. */
const VISIBLE_FIGHTERS = [0, 4, 14];
/** Highest Hangar level behind each visible module tier; the last one is open, so a typical one. */
const HANGAR_LEVELS = [0, 4, 9, 12];
/** Crew a large fleet takes up; the rest flies miners and freighters. */
const LARGE_FLEET_CREW_SHARE = 0.25;
/** How long a battle report says something about a target. */
const SCOUTING_LIFE_MS = 72 * 3_600_000;
/** A wave that did not come back met at least this much more than its own attack. */
const LOST_WAVE_MARGIN = 1.2;

/** Fighters the map lets one expect: the traffic tier, and the Hangar size once that is open. */
function visibleFighters(profile: StationVisualProfile): number {
  return (
    VISIBLE_FIGHTERS[profile.traffic.military] ??
    Math.round(
      calculateHangarCapacity(HANGAR_LEVELS[profile.modules.hangar] ?? 0) * LARGE_FLEET_CREW_SHARE
    )
  );
}

const sum = (values: Record<string, number> | null | undefined) =>
  Object.values(values ?? {}).reduce((total, value) => total + value, 0);

/**
 * What an attack should expect on arrival. What the map shows now sets the floor, with the target's
 * research taken to match the bot's own. The newest battle report of the last days only raises it:
 * targets rearm after a battle, so an old report alone promises far too easy a raid. One quick order
 * of Merlins comes on top. The forecast names only the station defense.
 */
export function expectedDefense(
  target: { id: string; visualProfile: StationVisualProfile },
  state: Pick<GoalBotState, 'now' | 'combatReports' | 'research'>
): number {
  const research = researchModifiers(state.research.levels);
  const merlin = requireSpacecraft('merlin').defense * research.shipDefense;
  const report = state.combatReports
    .filter(
      (candidate) =>
        candidate.side === 'attacker' &&
        candidate.defenderStationId === target.id &&
        candidate.winner !== null &&
        state.now.getTime() - new Date(candidate.arrivesAt).getTime() < SCOUTING_LIFE_MS
    )
    .sort((a, b) => new Date(b.arrivesAt).getTime() - new Date(a.arrivesAt).getTime())[0];
  const station = Math.max(
    estimateDefenseScore(target.visualProfile) * research.stationDefense,
    report?.scouting?.stationDefense ?? 0
  );
  // Ships that won the last battle are still there; beaten ones are gone.
  const ships = Math.max(
    visibleFighters(target.visualProfile) * merlin,
    report?.winner === 'defender' ? sum(report.scouting?.shipDefense) : 0
  );
  const lostWave = report?.winner === 'defender' ? sum(report.attackerShipAttack) : 0;
  return Math.max(station + ships, lostWave * LOST_WAVE_MARGIN) + EMERGENCY_BATCH * merlin;
}

// ---------------------------------------------------------------------------
// Reserve calculation
// ---------------------------------------------------------------------------

/**
 * Fraction of the own fighter attack that stays home during a raid. Small, because a larger wave
 * loses fewer ships, and nobody launches while an attack is on its way.
 */
const RESERVE_RATIO: Record<BotProfile, number> = {
  industrialist: 0.5,
  pioneer: 0.4,
  technocrat: 0.4,
  warlord: 0.15,
};

/**
 * Safety margins on estimated target defense per profile (GB-17). The winner loses
 * `(1 / margin)^1.5` at most: about 50% for the Industrialist, 67% for the Warlord.
 */
export const SAFETY_MARGIN: Record<BotProfile, number> = {
  industrialist: 1.6,
  pioneer: 1.5,
  technocrat: 1.5,
  warlord: 1.3,
};

const RECENT_ATTACK_BONUS = 0.15;
const UNSTABLE_COLONY_BONUS = 0.1;

/**
 * Calculate the minimum attack power that must be kept at a station as reserve.
 */
export function calculateReserve(
  localFighterAttack: number,
  profile: BotProfile,
  hasRecentAttack: boolean,
  isUnstableColony: boolean
): number {
  return Math.round(localFighterAttack * reserveRatio(profile, hasRecentAttack, isUnstableColony));
}

function reserveRatio(
  profile: BotProfile,
  hasRecentAttack: boolean,
  isUnstableColony: boolean
): number {
  let ratio = RESERVE_RATIO[profile];
  if (hasRecentAttack) ratio += RECENT_ATTACK_BONUS;
  if (isUnstableColony) ratio += UNSTABLE_COLONY_BONUS;
  return ratio;
}

// ---------------------------------------------------------------------------
// Target scoring
// ---------------------------------------------------------------------------

export interface ScoredConflictTarget {
  /** Net score for comparison (higher = better target). */
  score: number;
  breakdown: {
    retaliationValue: number;
    lootValue: number;
    defensePenalty: number;
  };
}

/**
 * Score a potential conflict target.
 * Higher score = more attractive target.
 */
export function scoreConflictTarget(params: {
  distance: number;
  visualProfile: StationVisualProfile;
  hostilityScore: number;
  profile: BotProfile;
  ownAttackPower: number;
  /** 0-100, from the attack forecast. */
  lootValue: number;
}): ScoredConflictTarget {
  const { distance, visualProfile, hostilityScore, profile, ownAttackPower, lootValue } = params;

  const estimatedDefense = estimateDefenseScore(visualProfile);
  const profileParams = PROFILE_PARAMS[profile];

  // Hostility-based retaliation value
  const retaliationValue =
    hostilityScore >= HOSTILITY_HOSTILE ? 40 : hostilityScore >= HOSTILITY_RIVAL ? 20 : 0;

  // Distance penalty: closer is better
  const maxDist = 200_000;
  const distancePenalty = Math.round(30 * Math.min(1, distance / maxDist));

  // Defense penalty: don't attack heavily defended targets
  const defensePenalty = Math.round(Math.min(estimatedDefense / 10, 30));

  // Profile aggression multiplier
  const aggressionMultiplier = profileParams.aggressionFactor;

  const rawScore =
    retaliationValue +
    lootValue +
    (ownAttackPower > estimatedDefense ? 15 : 0) - // confidence bonus
    distancePenalty -
    defensePenalty;

  return {
    score: Math.round(rawScore * aggressionMultiplier),
    breakdown: { retaliationValue, lootValue, defensePenalty },
  };
}

// ---------------------------------------------------------------------------
// Available excess attack power
// ---------------------------------------------------------------------------

/**
 * Fighter attack a station needs so that the part above its reserve fits a raid group on
 * `defense`: the margin, rounded up to whole ships of `shipAttack`, plus one for the rounded reserve.
 */
export function raidStrikeAttack(
  defense: number,
  profile: BotProfile,
  shipAttack: number,
  hasRecentAttack: boolean,
  isUnstableColony: boolean
): number {
  const required = Math.max(1, Math.round(defense * SAFETY_MARGIN[profile]));
  const group = shipAttack > 0 ? Math.ceil(required / shipAttack) * shipAttack : required;
  const ratio = reserveRatio(profile, hasRecentAttack, isUnstableColony);
  return Math.ceil((group + 1) / (1 - ratio));
}

/**
 * Calculate how much attack power is available for offensive actions
 * after deducting the local reserve.
 */
export function availableOffensivePower(localFighterAttack: number, reserveAttack: number): number {
  return Math.max(0, localFighterAttack - reserveAttack);
}
