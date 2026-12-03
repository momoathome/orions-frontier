import { z } from 'zod';
import { ResourceCostSchema } from './building.js';

/** Beginner missions in chain order (docs/onboarding.md). */
export const onboardingMissionKeys = [
  'assign_miner',
  'first_delivery',
  'warehouse_2',
  'spread_miners',
  'first_research',
  'shipyard_2',
  'scanner_3',
  'first_defense',
  'join_alliance',
  'spectral_analysis',
  'long_range_survey',
  'first_expedition',
  'colony_logistics',
] as const;

export const OnboardingMissionKeySchema = z.enum(onboardingMissionKeys);
export type OnboardingMissionKey = z.infer<typeof OnboardingMissionKeySchema>;

export const OnboardingRewardSchema = z
  .object({
    resources: z.array(ResourceCostSchema),
    spacecraft: z.object({ key: z.string(), amount: z.number() }).nullable(),
  })
  .meta({ id: 'OnboardingReward', description: 'Booked to the oldest active station.' });
export type OnboardingReward = z.infer<typeof OnboardingRewardSchema>;

export const OnboardingMissionStateSchema = z
  .object({
    key: OnboardingMissionKeySchema,
    chapter: z.number(),
    optional: z.boolean().describe('Can be claimed undone to skip it; skipping pays no reward.'),
    reward: OnboardingRewardSchema,
    done: z.boolean().describe('Condition met by the current game state.'),
    claimed: z.boolean(),
    progress: z
      .object({ current: z.number(), target: z.number() })
      .nullable()
      .describe('For missions that count something, e.g. miners on different resources.'),
  })
  .meta({ id: 'OnboardingMissionState' });
export type OnboardingMissionState = z.infer<typeof OnboardingMissionStateSchema>;

export const OnboardingStateSchema = z
  .object({
    missions: z.array(OnboardingMissionStateSchema),
    current: OnboardingMissionKeySchema.nullable().describe(
      'First unclaimed mission; null once the chain is done.'
    ),
    protectedUntil: z.iso.datetime().nullable(),
  })
  .meta({ id: 'OnboardingState' });
export type OnboardingState = z.infer<typeof OnboardingStateSchema>;

export const ClaimOnboardingMissionSchema = z
  .object({ missionKey: OnboardingMissionKeySchema })
  .meta({ id: 'ClaimOnboardingMission' });
export type ClaimOnboardingMission = z.infer<typeof ClaimOnboardingMissionSchema>;
