import { z } from 'zod';

/** What is counted per account. `max_` counters keep the highest value, all others add up. */
export const counterKeys = [
  'mined_carbon',
  'mined_titanium',
  'mined_hydrogenium',
  'mined_kyber_crystal',
  'mined_astatine',
  'mining_deliveries',
  'asteroids_exhausted',
  'salvaged',
  'miners_reassigned',
  'shipped',
  'warp_flights',
  'building_levels',
  'max_core',
  'max_warehouse',
  'max_scanner',
  'defense_levels',
  'ships_built',
  'miners_built',
  'warships_built',
  'heavy_warships_built',
  'research_levels',
  'expeditions',
  'colonies',
  'attacks_won',
  'defenses_won',
  'ships_destroyed',
  'looted',
  'flawless_wins',
  'stations_destroyed',
  'allies_defended',
  'max_briefing_chapter',
  'resources_lost',
  'lone_wins',
  'fleets_lost',
  'narrow_escapes',
  'paybacks',
  'restarts',
  'fortresses',
  'ancient_gate_salvaged',
  'derelict_ark_salvaged',
  'dyson_fragment_salvaged',
] as const;
export type CounterKey = (typeof counterKeys)[number];

export const achievementKeys = [
  'black_gold',
  'hull_stock',
  'fuel_line',
  'kyber_vein',
  'star_salt',
  'round_trip',
  'picked_clean',
  'salvage_rights',
  'autopilot',
  'supply_lines',
  'warp_speed',
  'foundation',
  'reactor_heart',
  'deep_vaults',
  'watchful_eye',
  'bulwark',
  'shipwright',
  'drill_sergeant',
  'strike_wing',
  'heavy_metal',
  'curious_mind',
  'into_the_dark',
  'new_horizons',
  'first_strike',
  'hold_the_line',
  'scrap_maker',
  'plunder',
  'untouched',
  'station_breaker',
  'comrade_in_arms',
  'full_spectrum',
  'briefed',
  'overflow',
  'lone_wolf',
  'wipeout',
  'not_today',
  'payback',
  'phoenix',
  'fortress',
  'gatecrasher',
  'ark_raider',
  'sphere_splinter',
] as const;
export const AchievementKeySchema = z.enum(achievementKeys);
export type AchievementKey = z.infer<typeof AchievementKeySchema>;

export const AchievementUnlockSchema = z
  .object({ key: AchievementKeySchema, tier: z.int().min(1).max(5) })
  .meta({ id: 'AchievementUnlock' });
export type AchievementUnlock = z.infer<typeof AchievementUnlockSchema>;

export const AchievementStateSchema = z
  .object({
    counters: z
      .partialRecord(z.enum(counterKeys), z.number())
      .describe('Account-wide totals; a missing counter is 0.'),
    unlocked: z.array(
      AchievementUnlockSchema.extend({
        unlockedAt: z.iso.datetime(),
        seen: z.boolean().describe('The player has been shown this unlock.'),
      }).meta({ id: 'UnlockedAchievement' })
    ),
  })
  .meta({ id: 'AchievementState' });
export type AchievementState = z.infer<typeof AchievementStateSchema>;

export const AchievementsSeenRequestSchema = z.object({
  unlocks: z.array(AchievementUnlockSchema).min(1).max(200),
});
export type AchievementsSeenRequest = z.infer<typeof AchievementsSeenRequestSchema>;
