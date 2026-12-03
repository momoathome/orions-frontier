import type { OnboardingMissionKey, OnboardingReward } from '@orions-frontier/shared';

export interface OnboardingMissionDefinition {
  key: OnboardingMissionKey;
  chapter: 1 | 2;
  /** Claiming it undone skips it without the reward. */
  optional?: true;
  reward: OnboardingReward;
}

const resources = (carbon: number, titanium: number, hydrogenium = 0) =>
  [
    { resourceKey: 'carbon' as const, amount: carbon },
    { resourceKey: 'titanium' as const, amount: titanium },
    { resourceKey: 'hydrogenium' as const, amount: hydrogenium },
  ].filter((cost) => cost.amount > 0);

/**
 * Chain order; each reward covers roughly 50–100 % of the next step's costs.
 * known-limit: placeholder values; lift after the first playtest of the chain.
 */
export const ONBOARDING_MISSIONS: readonly OnboardingMissionDefinition[] = [
  // Next: first delivery and Warehouse 2.
  { key: 'assign_miner', chapter: 1, reward: { resources: resources(120, 80), spacecraft: null } },
  // Next: Warehouse 2 (230 C, 170 T).
  {
    key: 'first_delivery',
    chapter: 1,
    reward: { resources: resources(170, 130), spacecraft: null },
  },
  // Next: a second Mole (80 C, 60 T, 50 H).
  {
    key: 'warehouse_2',
    chapter: 1,
    reward: { resources: resources(80, 60, 50), spacecraft: null },
  },
  // A Mole for the third resource; next: Extraction Algorithms (300 C, 180 T, 120 H).
  {
    key: 'spread_miners',
    chapter: 1,
    reward: { resources: resources(220, 140, 90), spacecraft: { key: 'mole', amount: 1 } },
  },
  // Next: Shipyard 2 (360 C, 240 T).
  {
    key: 'first_research',
    chapter: 1,
    reward: { resources: resources(270, 180), spacecraft: null },
  },
  // Next: Scanner 2 and 3 (680 C, 530 T).
  { key: 'shipyard_2', chapter: 1, reward: { resources: resources(500, 400), spacecraft: null } },
  // Next: Weapons 1 and a Merlin (270 C, 380 T, 150 H).
  {
    key: 'scanner_3',
    chapter: 1,
    reward: { resources: resources(200, 290, 110), spacecraft: null },
  },
  // End of chapter 1: the larger lump.
  {
    key: 'first_defense',
    chapter: 1,
    reward: { resources: resources(1000, 800, 600), spacecraft: null },
  },
  // Chapter 2. No reward: founding and disbanding an alliance would farm it.
  {
    key: 'join_alliance',
    chapter: 2,
    optional: true,
    reward: { resources: [], spacecraft: null },
  },
  // Next: Ion Propulsion 1 and Long-Range Survey (600 C, 1050 T, 1350 H).
  {
    key: 'spectral_analysis',
    chapter: 2,
    reward: { resources: resources(600, 1000, 1200), spacecraft: null },
  },
  // Next: a Voyager drone (150 C, 150 T, 400 H) and the first Core levels.
  {
    key: 'long_range_survey',
    chapter: 2,
    reward: { resources: resources(2000, 1500, 1000), spacecraft: null },
  },
  // Next: Laboratory 5, Core 5, Ion Propulsion 2.
  {
    key: 'first_expedition',
    chapter: 2,
    reward: { resources: resources(3000, 3500, 3000), spacecraft: null },
  },
  // End of chapter 2; fits a Warehouse 2.
  {
    key: 'colony_logistics',
    chapter: 2,
    reward: { resources: resources(6000, 6000, 5000), spacecraft: null },
  },
];
