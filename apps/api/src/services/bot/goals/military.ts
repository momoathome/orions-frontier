import type { BotProfile } from '../../../lib/db/schema/bot-controllers.js';
import {
  getSpacecraft,
  calculateCrewCapacity,
  calculateDefenseUpgradeCost,
  calculateShipyardBuildBonus,
  durationFactor,
  calculateDefenseUpgradeEffect,
  getDefenseUpgrade,
  requireSpacecraft,
  requirementBlockers,
  spacecrafts,
} from '@orions-frontier/game-config';
import { type DefenseUpgradeKey } from '@orions-frontier/shared';
import type { GoalBotState, StationSnapshot, GoalResult } from '../goal-state.js';
import type { GoalCandidate } from '../goal-driven-v1.js';
import { GOAL_CATEGORY } from '../goal-driven-v1.js';
import { EMERGENCY_BATCH, expectedDefense, raidStrikeAttack } from '../conflict-intel.js';
import { PROFILE_PARAMS } from '../profiles.js';
import {
  affordableAmount,
  asCosts,
  assignMinerTowardCosts,
  buildingCanUpgrade,
  canAcquireCosts,
  canAfford,
  costValue,
  freeCrewCapacity,
  getHangarLevel,
  hasActiveMining,
  hasFreeBuildSlot,
  incomeValue,
  stationBuildingLevels,
  stationModifiers,
  stepTowardBuildingLevel,
  stepTowardSpacecraft,
} from './shared.js';

// ---------------------------------------------------------------------------
// Defense & Strike Force
// ---------------------------------------------------------------------------

const TARGET_STRIKE_ATTACK = 80;
/** Part of the stock that counts as wealth; the rest is planned for buildings and research. */
const WEALTH_STOCK_SHARE = 0.2;

/** Defense score as combat counts it: defense upgrades times Shield Technology. */
function defenseScore(station: StationSnapshot): number {
  return (
    station.defense.reduce((sum, d) => {
      const effect = calculateDefenseUpgradeEffect(d.upgradeKey, d.level);
      return sum + effect.reduce((s, e) => s + e.value, 0);
    }, 0) * stationModifiers(station).stationDefense
  );
}

/** Available defense upgrades that can still be raised. */
function upgradeableDefenses(
  station: StationSnapshot
): { upgradeKey: DefenseUpgradeKey; level: number }[] {
  const buildings = stationBuildingLevels(station);
  return station.defense.filter((d) => {
    const def = getDefenseUpgrade(d.upgradeKey);
    return (
      d.level < def.maxLevel &&
      d.upgradeEndsAt === null &&
      requirementBlockers(def.requirements, station.research, buildings).length === 0
    );
  });
}

/** Total attack power of all fighters owned + in build at this station. */
function localFighterAttack(station: StationSnapshot): number {
  const analyticsFactor = stationModifiers(station).attack;
  const fleetPower = station.fleets
    .filter((f) => {
      const sc = getSpacecraft(f.spacecraftKey);
      return sc?.role === 'fighter';
    })
    .reduce(
      (sum, f) => sum + f.amount * (getSpacecraft(f.spacecraftKey)?.attack ?? 0) * analyticsFactor,
      0
    );
  const buildPower = station.builds
    .filter((b) => {
      const sc = getSpacecraft(b.spacecraftKey);
      return sc?.role === 'fighter';
    })
    .reduce(
      (sum, b) => sum + b.amount * (getSpacecraft(b.spacecraftKey)?.attack ?? 0) * analyticsFactor,
      0
    );
  return Math.floor(fleetPower + buildPower);
}

export function availableFighterAttack(station: StationSnapshot): number {
  const analyticsFactor = stationModifiers(station).attack;
  return Math.floor(
    station.fleets.reduce((sum, fleet) => {
      const spacecraft = getSpacecraft(fleet.spacecraftKey);
      return spacecraft?.role === 'fighter'
        ? sum + (fleet.amount - fleet.lockedAmount) * spacecraft.attack * analyticsFactor
        : sum;
    }, 0)
  );
}

export function wasRecentlyAttacked(
  state: GoalBotState,
  station: StationSnapshot,
  now: Date
): boolean {
  const cutoff = now.getTime() - 24 * 3_600_000;
  return state.combatReports.some(
    (report) =>
      report.defenderUserId === state.userId &&
      report.defenderStationId === station.id &&
      new Date(report.createdAt).getTime() >= cutoff
  );
}

/** When the next attack on the station arrives; null if none is on its way. */
export function incomingAttackAt(state: GoalBotState, station: StationSnapshot): Date | null {
  const arrivals = state.combatReports
    .filter(
      (report) =>
        report.side === 'defender' &&
        report.winner === null &&
        report.defenderStationId === station.id &&
        new Date(report.arrivesAt) > state.now
    )
    .map((report) => new Date(report.arrivesAt).getTime());
  return arrivals.length > 0 ? new Date(Math.min(...arrivals)) : null;
}

/** Launched since the bot last looked. */
const isAttackNews = (state: GoalBotState, station: StationSnapshot): boolean =>
  state.combatReports.some(
    (report) =>
      report.side === 'defender' &&
      report.winner === null &&
      report.defenderStationId === station.id &&
      new Date(report.createdAt) >= (state.lastLookAt ?? new Date(0))
  );

/** Station defense to reach: the profile's own, or enough for the last attacker to fail again. */
function defenseTarget(state: GoalBotState, station: StationSnapshot, profile: BotProfile): number {
  const cutoff = state.now.getTime() - 24 * 3_600_000;
  const attacks = state.combatReports
    .filter(
      (report) =>
        report.side === 'defender' &&
        report.defenderStationId === station.id &&
        new Date(report.arrivesAt).getTime() >= cutoff
    )
    .map((report) =>
      Object.values(report.attackerShipAttack ?? {}).reduce((sum, attack) => sum + attack, 0)
    );
  return Math.max(
    PROFILE_PARAMS[profile].defenseTarget,
    Math.round(Math.max(0, ...attacks) * ATTACKER_MARGIN)
  );
}

/** An attacker may return a little stronger. */
const ATTACKER_MARGIN = 1.2;
/** Warships per order when a fleet is built up or replaced. */
const MAX_FIGHTER_BATCH = 10;
/** On top of the safety margin; the larger the wave, the fewer ships it loses for the loot. */
const PROFITABLE_SUPERIORITY = 2.5;

/**
 * Best use of the stock while an attack is on its way: warships or defense that stand before it
 * arrives, else a later defense level. What is spent can no longer be plundered. Only the first
 * look at the attack answers it, or a bot could pour its whole income into every defense.
 */
export function stepDefendStation(
  state: GoalBotState,
  station: StationSnapshot
): Extract<GoalResult, { type: 'success' }> | null {
  const arrivesAt = incomingAttackAt(state, station);
  if (!arrivesAt || !isAttackNews(state, station)) return null;
  const seconds = (arrivesAt.getTime() - state.now.getTime()) / 1000;

  const crew = freeCrewCapacity(station);
  const shipyard = stationBuildingLevels(station).shipyard ?? 0;
  const buildFactor = durationFactor(
    calculateShipyardBuildBonus(shipyard) + stationModifiers(station).shipBuildBonus
  );
  // A running order would finish first, so ships behind it may come too late.
  const fighter =
    station.builds.length === 0
      ? unlockedFighters(station)
          .map(({ key }) => requireSpacecraft(key))
          .map((ship) => ({
            ship,
            amount: Math.min(
              affordableAmount(station, ship, EMERGENCY_BATCH),
              Math.floor(seconds / Math.ceil(ship.buildTime * buildFactor))
            ),
          }))
          .filter(({ ship, amount }) => amount > 0 && ship.crew <= crew)
          .sort(
            (a, b) =>
              b.ship.defense * b.amount - a.ship.defense * a.amount ||
              a.ship.key.localeCompare(b.ship.key)
          )[0]
      : undefined;
  if (fighter) {
    return {
      type: 'success',
      intent: {
        type: 'build_spacecraft',
        stationId: station.id,
        spacecraftKey: fighter.ship.key,
        amount: fighter.amount,
      },
      reason: `Attack on ${station.name} incoming: building ${fighter.amount}x ${fighter.ship.key} in time`,
    };
  }

  const slotFree = hasFreeBuildSlot(station) && !station.defense.some((row) => row.upgradeEndsAt);
  const best = slotFree ? bestDefenseUpgrade(station) : null;
  if (
    !best ||
    !canAfford(station, calculateDefenseUpgradeCost(best.upgradeKey, best.targetLevel))
  ) {
    return null;
  }
  return {
    type: 'success',
    intent: { type: 'upgrade_defense', stationId: station.id, upgradeKey: best.upgradeKey },
    reason: `Attack on ${station.name} incoming: raising ${best.upgradeKey} to ${best.targetLevel}`,
  };
}

/** Fighter types the station can build with its buildings and the owner's research. */
export function unlockedFighters(station: StationSnapshot): { key: string; attack: number }[] {
  const buildings = stationBuildingLevels(station);
  return spacecrafts
    .filter(
      (definition) =>
        definition.role === 'fighter' &&
        requirementBlockers(definition.requirements, station.research, buildings).length === 0
    )
    .map((definition) => ({ key: definition.key, attack: definition.attack }));
}

/** No fighter is unlocked yet, but the Merlin's research stands and only a building is missing. */
function merlinWaitsOnBuildings(station: StationSnapshot): boolean {
  const blockers = requirementBlockers(
    requireSpacecraft('merlin').requirements,
    station.research,
    stationBuildingLevels(station)
  );
  return blockers.length > 0 && blockers.every((blocker) => blocker.type === 'building');
}

/** Unlocked fighter with the best attack per crew that fits the free crew and the filter. */
function bestFighter(
  station: StationSnapshot,
  crew: number,
  filter: (fighter: ReturnType<typeof requireSpacecraft>) => boolean
) {
  return unlockedFighters(station)
    .map((fighter) => requireSpacecraft(fighter.key))
    .filter((fighter) => fighter.crew <= crew && filter(fighter))
    .sort(
      (left, right) =>
        right.attack / right.crew - left.attack / left.crew || left.key.localeCompare(right.key)
    )[0];
}

/** Choose the best defense upgrade by defense gain per cost. */
export function bestDefenseUpgrade(
  station: StationSnapshot,
  state?: GoalBotState
): { upgradeKey: DefenseUpgradeKey; targetLevel: number; gain: number } | null {
  const candidates = upgradeableDefenses(station);
  if (candidates.length === 0) return null;

  let best: {
    upgradeKey: DefenseUpgradeKey;
    targetLevel: number;
    gain: number;
    score: number;
  } | null = null;

  for (const d of candidates) {
    const targetLevel = d.level + 1;
    const currentEffect = calculateDefenseUpgradeEffect(d.upgradeKey, d.level);
    const nextEffect = calculateDefenseUpgradeEffect(d.upgradeKey, targetLevel);
    const gain =
      nextEffect.reduce((s, e) => s + e.value, 0) - currentEffect.reduce((s, e) => s + e.value, 0);
    const costs = calculateDefenseUpgradeCost(d.upgradeKey, targetLevel);
    if (state && !canAfford(station, costs) && !canAcquireCosts(state, station, costs)) continue;
    const totalCost = costs.reduce((s, c) => s + c.amount, 0);
    const costWeight = totalCost > 0 ? gain / totalCost : gain;
    const score = gain * 10 + costWeight * 100;

    if (!best || score > best.score) {
      best = { upgradeKey: d.upgradeKey, targetLevel, gain, score };
    }
  }

  return best
    ? { upgradeKey: best.upgradeKey, targetLevel: best.targetLevel, gain: best.gain }
    : null;
}

// ---------------------------------------------------------------------------
// Fortify generators & steps
// ---------------------------------------------------------------------------

export function generateFortifyCandidate(
  _state: GoalBotState,
  station: StationSnapshot,
  profile: BotProfile = 'industrialist'
): GoalCandidate | null {
  const current = defenseScore(station);
  const target = defenseTarget(_state, station, profile);
  if (current >= target) return null;
  if (!bestDefenseUpgrade(station, _state)) return null;

  // Higher base need for new colonies, recently attacked, or valuable stations
  const isNewColony = !hasActiveMining(station);
  const totalBuildings = station.buildings.filter((b) => b.level > 0).length;
  const valueFactor = Math.min(totalBuildings / 10, 1);

  let baseNeed = 30;
  if (isNewColony) baseNeed += 20;
  if (wasRecentlyAttacked(_state, station, _state.now)) baseNeed += 25;
  if (totalBuildings > 5) baseNeed += 15;
  baseNeed += Math.round((1 - current / target) * 30);

  return {
    goalType: 'fortify_station',
    category: GOAL_CATEGORY.fortify_station,
    targetRef: `station:${station.id}`,
    baseNeed,
    opportunity: 10,
    longTermValue: Math.round(30 * valueFactor),
    commitment: 0,
    cost: 15,
    risk: 5,
    blockers: 0,
  };
}

export async function stepFortifyStation(
  _state: GoalBotState,
  station: StationSnapshot,
  _targetRef: string,
  profile: BotProfile
): Promise<GoalResult> {
  const current = defenseScore(station);
  const target = defenseTarget(_state, station, profile);
  if (current >= target) {
    return {
      type: 'complete',
      goalType: 'fortify_station',
      targetRef: `station:${station.id}`,
      reason: `Station defense ${current} meets target ${target}`,
    };
  }

  // The server runs one defense upgrade per station at a time.
  const upgrading = station.defense.find((d) => d.upgradeEndsAt);
  if (upgrading) {
    return {
      type: 'waiting',
      reason: `Defense ${upgrading.upgradeKey} upgrading to level ${upgrading.level + 1}`,
    };
  }

  const best = bestDefenseUpgrade(station, _state);
  if (!best) {
    return {
      type: 'blocked',
      reason: `All defenses at max level or out of reach`,
    };
  }

  const costs = calculateDefenseUpgradeCost(best.upgradeKey, best.targetLevel);
  if (!canAfford(station, costs)) {
    const supply = assignMinerTowardCosts(
      _state,
      station,
      costs,
      `${best.upgradeKey} level ${best.targetLevel}`
    );
    if (supply) return supply;
    return {
      type: 'saving',
      reason: `Saving resources for ${best.upgradeKey} level ${best.targetLevel} (+${best.gain} defense)`,
      costs,
    };
  }

  return {
    type: 'success',
    intent: {
      type: 'upgrade_defense',
      stationId: station.id,
      upgradeKey: best.upgradeKey,
    },
    reason: `Upgrading ${best.upgradeKey} to level ${best.targetLevel} (+${best.gain} defense)`,
  };
}

// ---------------------------------------------------------------------------
// Strike Force generators & steps
// ---------------------------------------------------------------------------

/** An owner with less than this share of the bot's Influence is left alone. */
const FAIR_INFLUENCE_SHARE = 0.5;

/**
 * Bots never raid an ally, never start a fight with a player unless the player's alliance declared
 * war on theirs, and do not raid far smaller stations; retaliation is exempt. The map names the kind
 * of owner and the public ranking their Influence.
 */
export const isSpared = (
  state: GoalBotState,
  target: GoalBotState['visibleStations'][number]
): boolean =>
  state.alliance?.memberIds.has(target.ownerId) === true ||
  (target.ownerType === 'player' && !state.alliance?.enemyIds.has(target.ownerId)) ||
  (state.influence.get(target.ownerId) ?? 0) <
    (state.influence.get(state.userId) ?? 0) * FAIR_INFLUENCE_SHARE;

/**
 * Fighter attack the strike force aims for. A warlord sizes it to raid the weakest visible
 * station; the other profiles keep a fixed force and raid only weaker targets.
 */
/**
 * Attack that matches the wealth of the station, an hour of its mining and a part of its stock,
 * held by the crew its miners leave free. Both are what an attacker comes for.
 */
function wealthAttack(state: GoalBotState, station: StationSnapshot, profile: BotProfile): number {
  const fighter = bestFighter(station, Infinity, () => true);
  if (!fighter) return 0;
  const { fleetShare, minerCrewShare } = PROFILE_PARAMS[profile];
  const modifiers = stationModifiers(station);
  const crew =
    calculateCrewCapacity(getHangarLevel(station), modifiers.crew) * (1 - minerCrewShare);
  const wealth =
    incomeValue(state, station) + costValue(asCosts(station.resources)) * WEALTH_STOCK_SHARE;
  const ships = Math.min((wealth * fleetShare) / costValue(fighter.costs), crew / fighter.crew);
  return Math.floor(ships) * Math.floor(fighter.attack * modifiers.attack);
}

function strikeAttackTarget(
  state: GoalBotState,
  station: StationSnapshot,
  profile: BotProfile
): number {
  const base = Math.max(TARGET_STRIKE_ATTACK, wealthAttack(state, station, profile));
  if (profile !== 'warlord') return base;
  // Like a player, the bot learns of a protected owner only from a rejected attack.
  const defenses = state.visibleStations
    .filter(
      (target) =>
        !target.isOwn && !state.blockedRaidOwners?.has(target.ownerId) && !isSpared(state, target)
    )
    .map((target) => expectedDefense(target, state) * PROFITABLE_SUPERIORITY);
  if (defenses.length === 0) return base;
  const fighter = bestFighter(station, Infinity, () => true);
  const shipAttack = Math.floor((fighter?.attack ?? 0) * stationModifiers(station).attack);
  return Math.max(
    base,
    raidStrikeAttack(
      Math.min(...defenses),
      profile,
      shipAttack,
      wasRecentlyAttacked(state, station, state.now),
      !hasActiveMining(station)
    )
  );
}

export function generateBuildStrikeForceCandidate(
  _state: GoalBotState,
  station: StationSnapshot,
  profile: BotProfile = 'industrialist'
): GoalCandidate | null {
  const unlocked = unlockedFighters(station).map((fighter) => fighter.key);
  // A Merlin that only waits on the Shipyard counts too: the step upgrades the Shipyard first.
  const options =
    unlocked.length > 0 ? unlocked : merlinWaitsOnBuildings(station) ? ['merlin'] : [];
  if (options.length === 0) return null;
  if (
    !options.some((key) => {
      const costs = getSpacecraft(key)?.costs ?? [];
      return canAfford(station, costs) || canAcquireCosts(_state, station, costs);
    })
  ) {
    return null;
  }

  const current = localFighterAttack(station);
  const target = strikeAttackTarget(_state, station, profile);
  if (current >= target) return null;
  // Without crew room and a Hangar level left the step could only block.
  if (
    !buildingCanUpgrade(station, 'hangar') &&
    !bestFighter(station, freeCrewCapacity(station), () => true)
  ) {
    return null;
  }

  // Higher need for warlord, or if station was recently attacked
  const isNewColony = !hasActiveMining(station);
  let baseNeed = 30;
  if (!isNewColony) baseNeed += 10; // Established stations more likely to build force
  baseNeed += Math.round((1 - current / target) * 30);

  return {
    goalType: 'build_strike_force',
    category: GOAL_CATEGORY.build_strike_force,
    targetRef: `station:${station.id}`,
    baseNeed,
    opportunity: 15,
    longTermValue: 40,
    commitment: 0,
    cost: 25,
    risk: 10,
    blockers: 0,
  };
}

export async function stepBuildStrikeForce(
  _state: GoalBotState,
  station: StationSnapshot,
  _targetRef: string,
  profile: BotProfile
): Promise<GoalResult> {
  const current = localFighterAttack(station);
  const target = strikeAttackTarget(_state, station, profile);
  if (current >= target) {
    return {
      type: 'complete',
      goalType: 'build_strike_force',
      targetRef: `station:${station.id}`,
      reason: `Fighter attack ${current} meets target ${target}`,
    };
  }

  // Without an unlocked fighter the candidate came from a Merlin that waits on the Shipyard.
  if (unlockedFighters(station).length === 0) {
    return stepTowardSpacecraft(_state, station, 'merlin', 'strike force');
  }
  const crew = freeCrewCapacity(station);
  if (!bestFighter(station, crew, () => true)) {
    return stepTowardBuildingLevel(_state, station, 'hangar', 'fighter crew');
  }
  const best = bestFighter(station, crew, (fighter) => canAfford(station, fighter.costs));
  if (!best) {
    const reachable = bestFighter(station, crew, (fighter) =>
      canAcquireCosts(_state, station, fighter.costs)
    );
    if (!reachable) {
      return {
        type: 'blocked',
        reason: `No unlocked fighter has a reachable resource path at ${station.name}`,
      };
    }
    const supply = assignMinerTowardCosts(
      _state,
      station,
      reachable.costs,
      `${reachable.name} strike force`
    );
    if (supply) return supply;
    return {
      type: 'saving',
      reason: `Saving for ${reachable.key} at ${station.name}`,
      costs: reachable.costs,
    };
  }

  const shipAttack = Math.max(1, best.attack * stationModifiers(station).attack);
  const amount = affordableAmount(
    station,
    best,
    Math.min(MAX_FIGHTER_BATCH, Math.ceil((target - current) / shipAttack))
  );
  return {
    type: 'success',
    intent: {
      type: 'build_spacecraft',
      stationId: station.id,
      spacecraftKey: best.key,
      amount,
    },
    reason: `Building ${amount} ${best.key} (attack ${best.attack}, crew ${best.crew})`,
  };
}
