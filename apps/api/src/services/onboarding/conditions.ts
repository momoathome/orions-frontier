import type {
  BuildingLevels,
  OnboardingMissionKey,
  ResearchLevels,
  ResourceKey,
} from '@orions-frontier/shared';

/** The game state the beginner missions read, summed over the player's active stations. */
export interface OnboardingSnapshot {
  /** Visible primary resource per mining assignment. */
  assignmentResources: (ResourceKey | null)[];
  hasDelivery: boolean;
  /** Highest level per building over all stations. */
  buildingLevels: BuildingLevels;
  research: ResearchLevels;
  /** A research level is done or running. */
  researchStarted: boolean;
  /** Owned ships per key, docked or under way. */
  spacecraft: Partial<Record<string, number>>;
  inAlliance: boolean;
  /** Expeditions under way or arrived. */
  expeditionsSent: number;
}

export interface ConditionResult {
  done: boolean;
  progress: { current: number; target: number } | null;
}

const flag = (done: boolean): ConditionResult => ({ done, progress: null });
const count = (current: number, target: number): ConditionResult => ({
  done: current >= target,
  progress: { current: Math.min(current, target), target },
});

export const ONBOARDING_CONDITIONS: Record<
  OnboardingMissionKey,
  (snapshot: OnboardingSnapshot) => ConditionResult
> = {
  assign_miner: (s) => flag(s.assignmentResources.length > 0),
  first_delivery: (s) => flag(s.hasDelivery),
  warehouse_2: (s) => count(s.buildingLevels.warehouse ?? 0, 2),
  spread_miners: (s) => count(new Set(s.assignmentResources.filter((key) => key !== null)).size, 2),
  first_research: (s) => flag(s.researchStarted),
  shipyard_2: (s) => count(s.buildingLevels.shipyard ?? 0, 2),
  scanner_3: (s) => count(s.buildingLevels.scanner ?? 0, 3),
  first_defense: (s) => flag((s.research.weapons ?? 0) >= 1 && (s.spacecraft['merlin'] ?? 0) >= 1),
  join_alliance: (s) => flag(s.inAlliance),
  spectral_analysis: (s) => flag((s.research.spectral_analysis ?? 0) >= 1),
  long_range_survey: (s) => flag((s.research.long_range_survey ?? 0) >= 1),
  first_expedition: (s) => flag(s.expeditionsSent > 0),
  colony_logistics: (s) => flag((s.research.colony_logistics ?? 0) >= 1),
};
