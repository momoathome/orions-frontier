import { botStrengths, required, type ResourceKey } from '@orions-frontier/shared';
import type { BotProfile, BotStrength } from '../../lib/db/schema/bot-controllers.js';

export const GOAL_BOT_STRATEGY = 'goal_v1';
export const GOAL_BOT_STRATEGY_VERSION = '1';

/** What a unit of each resource is worth to a bot, for comparing costs, yields, loot and losses. */
export const BOT_RESOURCE_PREFERENCE_WEIGHTS: Record<ResourceKey, number> = {
  carbon: 1.0,
  titanium: 1.2,
  hydrogenium: 1.5,
  kyber_crystal: 2.0,
  astatine: 3.0,
};

/**
 * Profile parameters used by the goal-driven bot strategy (goal-driven-v1).
 * These are bot-strategy-internal values, not shared gameplay rules.
 */
export interface ProfileParams {
  futureWeight: number;
  riskWeight: number;
  colonizationFactor: number;
  aggressionFactor: number;
  /** Longest time a miner purchase may take to pay for itself. */
  paybackHorizonHours: number;
  /** Share of the Hangar crew that miners may take. */
  minerCrewShare: number;
  /** Station defense the profile keeps without having been attacked. */
  defenseTarget: number;
  /** A raid must pay for the ships it sends within this many flights, losses deducted. */
  raidPaybackFlights: number;
  /** Share of a station's wealth its warships are worth, as long as its crew allows. */
  fleetShare: number;
  /** Hours of mining a retaliation may cost. */
  retaliationLossHours: number;
}

export const PROFILE_PARAMS: Record<BotProfile, ProfileParams> = {
  industrialist: {
    futureWeight: 1.0,
    riskWeight: 1.3,
    colonizationFactor: 0.8,
    aggressionFactor: 0.5,
    paybackHorizonHours: 36,
    minerCrewShare: 0.8,
    defenseTarget: 80,
    raidPaybackFlights: 6,
    fleetShare: 0.25,
    retaliationLossHours: 2,
  },
  pioneer: {
    futureWeight: 1.1,
    riskWeight: 1.0,
    colonizationFactor: 1.5,
    aggressionFactor: 0.7,
    paybackHorizonHours: 24,
    minerCrewShare: 0.7,
    defenseTarget: 50,
    raidPaybackFlights: 6,
    fleetShare: 0.25,
    retaliationLossHours: 3,
  },
  technocrat: {
    futureWeight: 1.5,
    riskWeight: 1.0,
    colonizationFactor: 0.9,
    aggressionFactor: 0.8,
    paybackHorizonHours: 24,
    minerCrewShare: 0.7,
    defenseTarget: 50,
    raidPaybackFlights: 6,
    fleetShare: 0.25,
    retaliationLossHours: 3,
  },
  warlord: {
    futureWeight: 0.9,
    riskWeight: 0.7,
    colonizationFactor: 0.8,
    aggressionFactor: 1.5,
    paybackHorizonHours: 12,
    minerCrewShare: 0.55,
    defenseTarget: 50,
    raidPaybackFlights: 20,
    fleetShare: 1,
    retaliationLossHours: 8,
  },
};

export interface StrengthParams {
  /** Caps the payback horizon of the profile, and with it the number of miners. */
  maxPaybackHours: number;
  /** Hours of age each further station takes; 0 leaves only the limit every player has. */
  hoursPerColony: number;
  /** The bot looks in this often, like a player who is not online all day. */
  visitEveryHours: number;
  /** Share of its free warships it sends to an attacked member of its alliance. */
  supportShare: number;
}

/**
 * Players need neighbors they can raid and a few they have to fear, so the strengths differ; the
 * quality of the decisions does not. An even bot is meant to keep up with an active player.
 */
export const STRENGTH_PARAMS: Record<BotStrength, StrengthParams> = {
  weak: { maxPaybackHours: 5, hoursPerColony: 168, visitEveryHours: 4, supportShare: 0.1 },
  even: { maxPaybackHours: 12, hoursPerColony: 60, visitEveryHours: 2, supportShare: 0.3 },
  strong: { maxPaybackHours: Infinity, hoursPerColony: 0, visitEveryHours: 0.5, supportShare: 0.6 },
};

export type StrengthMix = Record<BotStrength, number>;

/** The strengths, the one that lags furthest behind its share of `mix` first. */
export function strengthsBehindMix(present: StrengthMix, mix: StrengthMix): BotStrength[] {
  const sum = (of: StrengthMix) => botStrengths.reduce((total, key) => total + of[key], 0);
  const bots = sum(present) + 1;
  const shares = sum(mix) || 1;
  const gap = (key: BotStrength) => (mix[key] / shares) * bots - present[key];
  return [...botStrengths].sort((a, b) => gap(b) - gap(a));
}

/** FNV-1a: the same text always gives the same number. */
export function stableHash(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

const TRAIT_SPREAD = 0.15;

/** The bot's own leaning, a factor of 0.85 to 1.15, so two bots of a profile are no twins. */
export const botTrait = (
  userId: string,
  trait: 'paybackHorizon' | 'minerCrew' | 'raidProfit'
): number =>
  1 - TRAIT_SPREAD + ((stableHash(`${userId}:${trait}`) % 1000) / 999) * 2 * TRAIT_SPREAD;

/**
 * Deterministically assigns a bot profile from a stable key.
 * Uses SeededRng with the provided seed to ensure reproducibility.
 */
export function profileForKey(seed: string): BotProfile {
  const profiles: BotProfile[] = ['industrialist', 'pioneer', 'technocrat', 'warlord'];
  return required(profiles[stableHash(seed) % profiles.length], 'profile');
}
