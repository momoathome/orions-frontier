import type { BotProfile } from '../../../lib/db/schema/bot-controllers.js';
import { getSpacecraft } from '@orions-frontier/game-config';
import type { GoalBotState, RaidPlan, StationSnapshot, GoalResult } from '../goal-state.js';
import type { GoalCandidate } from '../goal-driven-v1.js';
import { GOAL_CATEGORY } from '../goal-driven-v1.js';
import {
  calculateHostility,
  calculateReserve,
  expectedDefense,
  availableOffensivePower,
  SAFETY_MARGIN,
  scoreConflictTarget,
} from '../conflict-intel.js';
import { BOT_RESOURCE_PREFERENCE_WEIGHTS, botTrait, PROFILE_PARAMS } from '../profiles.js';
import {
  availableFighterAttack,
  incomingAttackAt,
  isSpared,
  wasRecentlyAttacked,
} from './military.js';
import { hasActiveMining, incomeValue, stationModifiers } from './shared.js';

// ---------------------------------------------------------------------------
// Raid & Retaliate
// ---------------------------------------------------------------------------

/** Cooldown durations in ms. */
const COOLDOWN_WIN_MS = 24 * 3_600_000;
const COOLDOWN_LOSS_MS = 24 * 3_600_000;
const COOLDOWN_RETRY_RETALIATION_MS = 1 * 3_600_000;

/** Fighter attack a station can send without touching its reserve. */
function offensivePower(
  state: GoalBotState,
  station: StationSnapshot,
  profile: BotProfile
): number {
  const attack = availableFighterAttack(station);
  return availableOffensivePower(
    attack,
    calculateReserve(
      attack,
      profile,
      wasRecentlyAttacked(state, station, state.now),
      !hasActiveMining(station)
    )
  );
}

/**
 * Every docked fighter above the reserve: a larger wave loses fewer ships against the same
 * defense and carries more home. Docked bombers join; they add integrity damage if it wins.
 */
export function raidFleet(
  state: GoalBotState,
  station: StationSnapshot,
  profile: BotProfile
): { fleet: Record<string, number>; attack: number } {
  let left = offensivePower(state, station, profile);
  let attack = 0;
  const fleet: Record<string, number> = {};
  const docked = station.fleets
    .map((row) => ({
      key: row.spacecraftKey,
      available: row.amount - row.lockedAmount,
      role: getSpacecraft(row.spacecraftKey)?.role,
      shipAttack: Math.floor(
        (getSpacecraft(row.spacecraftKey)?.attack ?? 0) * stationModifiers(station).attack
      ),
    }))
    .filter((row) => row.available > 0 && row.shipAttack > 0)
    .sort((a, b) => b.shipAttack - a.shipAttack || a.key.localeCompare(b.key));
  for (const row of docked.filter(({ role }) => role === 'fighter')) {
    const amount = Math.min(row.available, Math.floor(left / row.shipAttack));
    if (amount <= 0) continue;
    fleet[row.key] = amount;
    left -= amount * row.shipAttack;
    attack += amount * row.shipAttack;
  }
  if (attack > 0) {
    for (const row of docked) if (row.role === 'bomber') fleet[row.key] = row.available;
  }
  return { fleet, attack };
}

export function isEligibleAttackSource(
  state: GoalBotState,
  station: StationSnapshot,
  targetStationId: string,
  profile: BotProfile
): boolean {
  const target = state.visibleStations.find((candidate) => candidate.id === targetStationId);
  // With an attack on its way the warships stay home.
  if (!target || incomingAttackAt(state, station)) return false;
  const requiredAttack = Math.max(
    1,
    Math.round(expectedDefense(target, state) * SAFETY_MARGIN[profile])
  );
  return raidFleet(state, station, profile).attack >= requiredAttack;
}

const MIN_INCOME_VALUE = 100;

/** Weighted value of an hour of mining at the source; a stalled station counts a small one. */
const sourceIncome = (state: GoalBotState, sourceId: string): number => {
  const source = state.ownStations.find((station) => station.id === sourceId);
  return Math.max(MIN_INCOME_VALUE, source ? incomeValue(state, source) : 0);
};

/** A single fighter on a raid only raises the alarm. */
const MIN_RAID_SHIPS = 3;

/** What a raid leaves: the loot without the ships it costs and the Hydrogenium it burns. */
export const raidProfit = (plan: RaidPlan): number =>
  plan.lootValue -
  plan.lossValue -
  (plan.warpFuel ?? 0) * BOT_RESOURCE_PREFERENCE_WEIGHTS.hydrogenium;

/** Whether the loot is worth the flight and the ships it is expected to cost. */
export function isRaidWorthwhile(
  state: GoalBotState,
  plan: RaidPlan,
  profile: BotProfile
): boolean {
  const ships = Object.values(plan.fleet).reduce((sum, amount) => sum + amount, 0);
  if (ships < MIN_RAID_SHIPS) return false;
  const profit = raidProfit(plan);
  const wanted =
    (plan.fleetValue / PROFILE_PARAMS[profile].raidPaybackFlights) *
    botTrait(state.userId, 'raidProfit');
  if (plan.winChance === 'high') return profit >= wanted;
  // Only a warlord gambles, and only for a clear gain.
  return (
    plan.winChance === 'medium' &&
    profile === 'warlord' &&
    profit >= Math.max(wanted, plan.lossValue)
  );
}

/** A retaliation need not pay, but it must be safe and not ruin the bot. */
export const isRetaliationBearable = (state: GoalBotState, plan: RaidPlan, profile: BotProfile) =>
  plan.winChance === 'high' &&
  -raidProfit(plan) <=
    sourceIncome(state, plan.sourceId) * PROFILE_PARAMS[profile].retaliationLossHours;

/** Profit on a 0-100 scale: 100 once a single raid pays for a third of the ships it sends. */
const lootScore = (plan: RaidPlan): number =>
  Math.min(100, Math.round((300 * Math.max(0, raidProfit(plan))) / Math.max(1, plan.fleetValue)));

/** Own station with an unresolved attack on one of the given stations, and that attack. */
function activeAttack(state: GoalBotState, targetStationIds: readonly string[]) {
  for (const station of state.ownStations) {
    const mission = station.combatMissions.find((candidate) =>
      targetStationIds.includes(candidate.defenderStationId)
    );
    if (mission) return { station, mission };
  }
  return undefined;
}

const nearestTo = (target: { x: number; y: number }) => (a: StationSnapshot, b: StationSnapshot) =>
  Math.hypot(a.x - target.x, a.y - target.y) - Math.hypot(b.x - target.x, b.y - target.y) ||
  a.id.localeCompare(b.id);

/** Raid source: the station already attacking the target, else the nearest eligible one. */
export function raidSource(
  state: GoalBotState,
  targetStationId: string,
  profile: BotProfile
): StationSnapshot | undefined {
  const attacking = activeAttack(state, [targetStationId]);
  if (attacking) return attacking.station;
  const target = state.visibleStations.find((station) => station.id === targetStationId);
  if (!target) return undefined;
  return state.ownStations
    .filter((station) => isEligibleAttackSource(state, station, targetStationId, profile))
    .sort(nearestTo(target))[0];
}

/**
 * Retaliation source: the station already attacking one of the owner's visible stations, else the
 * eligible station nearest to one of them, more free attack breaking ties.
 */
export function retaliationSource(
  state: GoalBotState,
  ownerId: string,
  profile: BotProfile
): StationSnapshot | undefined {
  const targets = state.visibleStations.filter(
    (station) => station.ownerId === ownerId && !station.isOwn
  );
  const attacking = activeAttack(
    state,
    targets.map((target) => target.id)
  );
  if (attacking) return attacking.station;
  const distance = (station: StationSnapshot) =>
    Math.min(
      ...targets
        .filter((target) => isEligibleAttackSource(state, station, target.id, profile))
        .map((target) => Math.hypot(station.x - target.x, station.y - target.y))
    );
  return state.ownStations
    .filter((station) => Number.isFinite(distance(station)))
    .sort(
      (a, b) =>
        distance(a) - distance(b) ||
        availableFighterAttack(b) - availableFighterAttack(a) ||
        a.id.localeCompare(b.id)
    )[0];
}

/**
 * Check if this station has attacked the given owner recently (cooldown). `ownAttack` tells
 * whether the newest report is the bot's own attack.
 */
export function hasCooldown(
  state: GoalBotState,
  ownerId: string,
  now: Date
): { onCooldown: boolean; ownAttack?: boolean; reason?: string } {
  const relevant = state.combatReports.filter(
    (r) =>
      (r.attackerUserId === state.userId || r.defenderUserId === state.userId) &&
      (r.attackerUserId === ownerId || r.defenderUserId === ownerId)
  );
  const last = [...relevant].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  )[0];
  if (!last) return { onCooldown: false };

  const elapsed = now.getTime() - new Date(last.createdAt).getTime();
  const isAttacker = last.attackerUserId === state.userId;

  if (isAttacker && last.winner === 'attacker') {
    if (elapsed < COOLDOWN_WIN_MS) {
      return {
        onCooldown: true,
        ownAttack: true,
        reason: `Cooldown after won attack (${Math.round((COOLDOWN_WIN_MS - elapsed) / 60_000)}min remaining)`,
      };
    }
  } else if (isAttacker && last.winner !== 'attacker') {
    if (elapsed < COOLDOWN_LOSS_MS) {
      return {
        onCooldown: true,
        ownAttack: true,
        reason: `Cooldown after lost attack (${Math.round((COOLDOWN_LOSS_MS - elapsed) / 60_000)}min remaining)`,
      };
    }
  } else if (!isAttacker) {
    const hasRetaliated = relevant.some(
      (r) => r.attackerUserId === state.userId && r.defenderUserId === ownerId
    );
    if (hasRetaliated && elapsed < COOLDOWN_WIN_MS) {
      return { onCooldown: true, reason: `Already retaliated recently` };
    }
    if (elapsed < COOLDOWN_RETRY_RETALIATION_MS) {
      return {
        onCooldown: true,
        reason: `Recent attack, waiting for retaliation window (${Math.round((COOLDOWN_RETRY_RETALIATION_MS - elapsed) / 60_000)}min)`,
      };
    }
  }

  return { onCooldown: false };
}

/** Generate raid candidates from the forecast attacks that pay. */
export function generateRaidCandidates(state: GoalBotState, profile: BotProfile): GoalCandidate[] {
  return [...(state.raidPlans ?? [])].flatMap(([targetId, plan]) => {
    const target = state.visibleStations.find((station) => station.id === targetId);
    const source = state.ownStations.find((station) => station.id === plan.sourceId);
    if (!target || !source) return [];
    if (state.blockedRaidOwners?.has(target.ownerId)) return [];
    if (hasCooldown(state, target.ownerId, state.now).onCooldown) return [];
    if (isSpared(state, target) || !isRaidWorthwhile(state, plan, profile)) return [];
    const scored = scorePlan(state, source, target, plan, profile);
    if (scored.score <= 0) return [];
    return [
      {
        goalType: 'raid' as const,
        category: GOAL_CATEGORY.raid,
        targetRef: `station:${target.id}`,
        baseNeed: Math.min(scored.score, 100),
        opportunity: scored.breakdown.lootValue,
        longTermValue: Math.round(scored.breakdown.retaliationValue / 2),
        commitment: 0,
        cost: Math.round(scored.breakdown.defensePenalty / 2),
        risk: scored.breakdown.defensePenalty,
        blockers: 0,
      },
    ];
  });
}

const scorePlan = (
  state: GoalBotState,
  source: StationSnapshot,
  target: GoalBotState['visibleStations'][number],
  plan: RaidPlan,
  profile: BotProfile
) =>
  scoreConflictTarget({
    distance: Math.hypot(target.x - source.x, target.y - source.y),
    visualProfile: target.visualProfile,
    hostilityScore: calculateHostility(
      state.userId,
      state.combatReports,
      state.now,
      target.ownerId
    ),
    profile,
    ownAttackPower: plan.attack,
    lootValue: lootScore(plan),
  });

export type ConflictOpportunityStage =
  | 'no_visible_target'
  | 'target_protected'
  | 'target_on_cooldown'
  | 'insufficient_fleet_or_reserve'
  | 'non_positive_target_score'
  | 'viable_target';

export interface ConflictOpportunitySnapshot {
  visibleTargets: number;
  eligibleAfterProtectionAndCooldown: number;
  sufficientFleetAndReserve: number;
  viableTargets: number;
  lastExclusionStage: ConflictOpportunityStage;
}

/**
 * Explain how far visible raid targets progressed through the authoritative filters.
 * This is diagnostic-only and deliberately separate from candidate generation.
 */
export function analyzeConflictOpportunities(
  state: GoalBotState,
  profile: BotProfile
): ConflictOpportunitySnapshot {
  const visibleTargets = state.visibleStations.filter((target) => !target.isOwn);
  if (visibleTargets.length === 0) {
    return {
      visibleTargets: 0,
      eligibleAfterProtectionAndCooldown: 0,
      sufficientFleetAndReserve: 0,
      viableTargets: 0,
      lastExclusionStage: 'no_visible_target',
    };
  }

  const protectedOwnerIds = new Set(state.conflictDiagnostics.protectedOwnerIds);
  const eligibleTargets = [];
  let protectedTargets = 0;
  let cooldownTargets = 0;
  for (const target of visibleTargets) {
    if (protectedOwnerIds.has(target.ownerId)) {
      protectedTargets += 1;
      continue;
    }
    const cooldown = hasCooldown(state, target.ownerId, state.now);
    if (cooldown.onCooldown) {
      cooldownTargets += 1;
      continue;
    }
    eligibleTargets.push(target);
  }

  const sufficientlyPowered = eligibleTargets.filter((target) =>
    state.ownStations.some((station) => isEligibleAttackSource(state, station, target.id, profile))
  );
  const viableTargetIds = new Set(
    generateRaidCandidates(state, profile).map((candidate) => candidate.targetRef.slice(8))
  );
  const viableTargets = sufficientlyPowered.filter((target) =>
    viableTargetIds.has(target.id)
  ).length;

  let lastExclusionStage: ConflictOpportunityStage;
  if (viableTargets > 0) lastExclusionStage = 'viable_target';
  else if (sufficientlyPowered.length > 0) lastExclusionStage = 'non_positive_target_score';
  else if (eligibleTargets.length > 0) lastExclusionStage = 'insufficient_fleet_or_reserve';
  else if (cooldownTargets > 0) lastExclusionStage = 'target_on_cooldown';
  else if (protectedTargets > 0) lastExclusionStage = 'target_protected';
  else lastExclusionStage = 'no_visible_target';

  return {
    visibleTargets: visibleTargets.length,
    eligibleAfterProtectionAndCooldown: eligibleTargets.length,
    sufficientFleetAndReserve: sufficientlyPowered.length,
    viableTargets,
    lastExclusionStage,
  };
}

/** Owners whose attack hit one of the bot's stations within a day. */
export function attackersToRetaliate(state: GoalBotState): ReadonlySet<string> {
  const cutoff = state.now.getTime() - 24 * 3_600_000;
  return new Set(
    state.combatReports
      .filter(
        (report) =>
          report.defenderUserId === state.userId &&
          report.winner !== null &&
          new Date(report.createdAt).getTime() >= cutoff
      )
      .map((report) => report.attackerUserId)
  );
}

/** Generate retaliation candidates from combat reports and the forecasts against the attackers. */
export function generateRetaliateCandidates(
  state: GoalBotState,
  profile: BotProfile
): GoalCandidate[] {
  const attackers = attackersToRetaliate(state);
  const candidates = new Map<string, GoalCandidate>();
  for (const [targetId, plan] of state.raidPlans ?? []) {
    const target = state.visibleStations.find((station) => station.id === targetId);
    const source = state.ownStations.find((station) => station.id === plan.sourceId);
    if (!target || !source || !attackers.has(target.ownerId)) continue;
    if (state.blockedRaidOwners?.has(target.ownerId)) continue;
    if (hasCooldown(state, target.ownerId, state.now).onCooldown) continue;
    if (!isRetaliationBearable(state, plan, profile)) continue;
    const scored = scorePlan(state, source, target, plan, profile);
    const candidate: GoalCandidate = {
      goalType: 'retaliate',
      category: GOAL_CATEGORY.retaliate,
      targetRef: `user:${target.ownerId}`,
      baseNeed: Math.min(Math.max(0, scored.score) + 20, 100),
      opportunity: scored.breakdown.lootValue,
      longTermValue: 50,
      commitment: 0,
      cost: Math.round(scored.breakdown.defensePenalty / 2),
      risk: scored.breakdown.defensePenalty,
      blockers: 0,
    };
    const existing = candidates.get(candidate.targetRef);
    if (!existing || candidate.baseNeed > existing.baseNeed) {
      candidates.set(candidate.targetRef, candidate);
    }
  }
  return [...candidates.values()];
}

/** Execute a raid against a visible target station. */
export async function stepRaid(
  _state: GoalBotState,
  station: StationSnapshot,
  targetRef: string,
  profile: BotProfile,
  retaliation = false
): Promise<GoalResult> {
  const [, targetStationId = ''] = targetRef.split(':');

  const attack = activeAttack(_state, [targetStationId]);
  if (attack) {
    return {
      type: 'waiting',
      reason: `Attack on ${targetStationId} from ${attack.station.name} is ${attack.mission.status}`,
    };
  }

  const attackPower = availableFighterAttack(station);
  if (attackPower <= 0) {
    return {
      type: 'blocked',
      reason: `No fighter attack power at ${station.name}`,
    };
  }

  const target = _state.visibleStations.find((s) => s.id === targetStationId);
  if (!target) {
    return {
      type: 'blocked',
      reason: `Target station ${targetStationId} not visible`,
    };
  }

  const cooldown = hasCooldown(_state, target.ownerId, _state.now);
  if (cooldown.onCooldown) {
    // Only the bot's own attack finishes the raid; a cooldown from being attacked only delays it.
    return cooldown.ownAttack
      ? {
          type: 'complete',
          goalType: 'raid',
          targetRef,
          reason: cooldown.reason ?? `Attack on ${targetStationId} completed`,
        }
      : { type: 'waiting', reason: cooldown.reason ?? `Raid on ${targetStationId} delayed` };
  }

  // The plan was forecast for this very decision, so the launch rests on current figures.
  const plan = _state.raidPlans?.get(targetStationId);
  if (plan?.sourceId !== station.id) {
    return { type: 'blocked', reason: `No safe attack on ${target.name || targetStationId} now` };
  }
  const acceptable = retaliation
    ? isRetaliationBearable(_state, plan, profile)
    : isRaidWorthwhile(_state, plan, profile);
  if (!acceptable) {
    return {
      type: 'blocked',
      reason: `Attack on ${target.name || targetStationId} no longer pays (${plan.winChance} chance, loot ${Math.round(plan.lootValue)}, losses ${Math.round(plan.lossValue)})`,
    };
  }
  const composition = Object.entries(plan.fleet)
    .map(([key, amount]) => `${amount}x ${key}`)
    .join(', ');

  return {
    type: 'success',
    intent: {
      type: 'start_attack',
      stationId: station.id,
      targetStationId,
      fleet: plan.fleet,
      warpFuel: plan.warpFuel,
    },
    reason: `Attacking ${target.name || targetStationId} with ${composition} (${plan.winChance} chance, loot from ${Math.round(plan.lootValue)}, losses up to ${Math.round(plan.lossValue)})`,
  };
}

/** Execute a retaliation against a known attacker. */
export async function stepRetaliate(
  _state: GoalBotState,
  station: StationSnapshot,
  targetRef: string,
  profile: BotProfile
): Promise<GoalResult> {
  const [, ownerId = ''] = targetRef.split(':');
  const ownerStations = _state.visibleStations.filter(
    (candidate) => candidate.ownerId === ownerId && !candidate.isOwn
  );

  // Launched fighters are locked, so no source stays eligible until the attack resolves.
  const attack = activeAttack(
    _state,
    ownerStations.map((candidate) => candidate.id)
  );
  if (attack) {
    return {
      type: 'waiting',
      reason: `Retaliation on ${ownerId} from ${attack.station.name} is ${attack.mission.status}`,
    };
  }
  const cooldown = hasCooldown(_state, ownerId, _state.now);
  if (cooldown.onCooldown && cooldown.ownAttack) {
    return {
      type: 'complete',
      goalType: 'retaliate',
      targetRef,
      reason: cooldown.reason ?? `Retaliation on ${ownerId} completed`,
    };
  }

  const target = ownerStations
    .filter((candidate) => isEligibleAttackSource(_state, station, candidate.id, profile))
    .sort((a, b) => {
      const distanceA = Math.hypot(a.x - station.x, a.y - station.y);
      const distanceB = Math.hypot(b.x - station.x, b.y - station.y);
      return distanceA - distanceB || a.id.localeCompare(b.id);
    })[0];
  if (!target) {
    return {
      type: 'blocked',
      reason: `No visible station for attacker ${ownerId}`,
    };
  }

  return stepRaid(_state, station, `station:${target.id}`, profile, true);
}
