import { z } from 'zod';

export const botProfiles = ['industrialist', 'pioneer', 'technocrat', 'warlord'] as const;
export const BotProfileSchema = z.enum(botProfiles);
export type BotProfile = z.infer<typeof BotProfileSchema>;

export const goalTypes = [
  'stabilize_station',
  'increase_income',
  'increase_capacity',
  'research_technology',
  'explore_sector',
  'establish_colony',
  'fortify_station',
  'build_strike_force',
  'raid',
  'retaliate',
  'salvage',
  'onboarding_mission',
] as const;
export const GoalTypeSchema = z.enum(goalTypes);
export type GoalType = z.infer<typeof GoalTypeSchema>;
