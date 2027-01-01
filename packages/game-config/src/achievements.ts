import type { AchievementKey, CounterKey } from '@orions-frontier/shared';

export const ACHIEVEMENT_CATEGORIES = [
  'Mining',
  'Logistics',
  'Construction',
  'Fleet',
  'Research',
  'Exploration',
  'Combat',
  'Alliance',
  'Feats',
] as const;
export type AchievementCategory = (typeof ACHIEVEMENT_CATEGORIES)[number];

export interface AchievementDefinition {
  key: AchievementKey;
  /** Feats are earned once; every other achievement has five tiers. */
  category: AchievementCategory;
  name: string;
  /** `{n}` is the target; "(one|many)" picks the word that fits it. */
  goal: string;
  /** With several, the lowest one is the progress. */
  counters: readonly CounterKey[];
  tiers: readonly number[];
}

/**
 * Rough pace: tier I on the first day, II in the first week, III in the first month, IV after three
 * months, V after a year.
 * known-limit: combat targets are estimates, since bots rarely fight; adjust them to real players.
 * Raising a target is free, lowering one needs a migration for players already past it.
 */
export const ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    key: 'black_gold',
    category: 'Mining',
    name: 'Black Gold',
    goal: 'Deliver {n} Carbon to your stations',
    counters: ['mined_carbon'],
    tiers: [1_000, 8_000, 50_000, 250_000, 1_200_000],
  },
  {
    key: 'hull_stock',
    category: 'Mining',
    name: 'Hull Stock',
    goal: 'Deliver {n} Titanium to your stations',
    counters: ['mined_titanium'],
    tiers: [1_000, 8_000, 50_000, 250_000, 1_200_000],
  },
  {
    key: 'fuel_line',
    category: 'Mining',
    name: 'Fuel Line',
    goal: 'Deliver {n} Hydrogenium to your stations',
    counters: ['mined_hydrogenium'],
    tiers: [500, 4_000, 25_000, 125_000, 600_000],
  },
  {
    key: 'kyber_vein',
    category: 'Mining',
    name: 'Kyber Vein',
    goal: 'Deliver {n} Kyber Crystal to your stations',
    counters: ['mined_kyber_crystal'],
    tiers: [100, 800, 5_000, 25_000, 120_000],
  },
  {
    key: 'star_salt',
    category: 'Mining',
    name: 'Star Salt',
    goal: 'Deliver {n} Astatine to your stations',
    counters: ['mined_astatine'],
    tiers: [150, 1_200, 8_000, 40_000, 200_000],
  },
  {
    key: 'round_trip',
    category: 'Mining',
    name: 'Round Trip',
    goal: 'Complete {n} mining deliveries',
    counters: ['mining_deliveries'],
    tiers: [10, 150, 1_000, 5_000, 25_000],
  },
  {
    key: 'picked_clean',
    category: 'Mining',
    name: 'Picked Clean',
    goal: 'Exhaust {n} (asteroid|asteroids)',
    counters: ['asteroids_exhausted'],
    tiers: [1, 10, 75, 350, 1_500],
  },
  {
    key: 'salvage_rights',
    category: 'Mining',
    name: 'Salvage Rights',
    goal: 'Salvage {n} resources from wrecks and debris',
    counters: ['salvaged'],
    tiers: [500, 4_000, 25_000, 125_000, 600_000],
  },
  {
    key: 'autopilot',
    category: 'Mining',
    name: 'Autopilot',
    goal: 'Have {n} miners reassigned on their own',
    counters: ['miners_reassigned'],
    tiers: [5, 50, 250, 1_000, 5_000],
  },
  {
    key: 'supply_lines',
    category: 'Logistics',
    name: 'Supply Lines',
    goal: 'Ship {n} resources between your stations',
    counters: ['shipped'],
    tiers: [1_000, 10_000, 75_000, 400_000, 2_000_000],
  },
  {
    key: 'warp_speed',
    category: 'Logistics',
    name: 'Warp Speed',
    goal: 'Finish {n} (flight|flights) with the warp drive',
    counters: ['warp_flights'],
    tiers: [1, 25, 200, 1_000, 5_000],
  },
  {
    key: 'foundation',
    category: 'Construction',
    name: 'Foundation',
    goal: 'Complete {n} building upgrades',
    counters: ['building_levels'],
    tiers: [10, 50, 150, 400, 1_000],
  },
  {
    key: 'reactor_heart',
    category: 'Construction',
    name: 'Reactor Heart',
    goal: 'Raise a Core to level {n}',
    counters: ['max_core'],
    tiers: [3, 6, 10, 15, 20],
  },
  {
    key: 'deep_vaults',
    category: 'Construction',
    name: 'Deep Vaults',
    goal: 'Raise a Warehouse to level {n}',
    counters: ['max_warehouse'],
    tiers: [3, 6, 10, 15, 20],
  },
  {
    key: 'watchful_eye',
    category: 'Construction',
    name: 'Watchful Eye',
    goal: 'Raise a Scanner to level {n}',
    counters: ['max_scanner'],
    tiers: [3, 6, 10, 15, 20],
  },
  {
    key: 'bulwark',
    category: 'Construction',
    name: 'Bulwark',
    goal: 'Complete {n} defense upgrades',
    counters: ['defense_levels'],
    tiers: [3, 15, 50, 120, 300],
  },
  {
    key: 'shipwright',
    category: 'Fleet',
    name: 'Shipwright',
    goal: 'Build {n} ships',
    counters: ['ships_built'],
    tiers: [5, 50, 250, 1_000, 5_000],
  },
  {
    key: 'drill_sergeant',
    category: 'Fleet',
    name: 'Drill Sergeant',
    goal: 'Build {n} miners',
    counters: ['miners_built'],
    tiers: [3, 15, 50, 150, 500],
  },
  {
    key: 'strike_wing',
    category: 'Fleet',
    name: 'Strike Wing',
    goal: 'Build {n} warships',
    counters: ['warships_built'],
    tiers: [5, 50, 250, 1_000, 5_000],
  },
  {
    key: 'heavy_metal',
    category: 'Fleet',
    name: 'Heavy Metal',
    goal: 'Build {n} heavy (warship|warships), Horus or Reaper',
    counters: ['heavy_warships_built'],
    tiers: [1, 5, 25, 75, 250],
  },
  {
    key: 'curious_mind',
    category: 'Research',
    name: 'Curious Mind',
    goal: 'Complete {n} research (level|levels)',
    counters: ['research_levels'],
    tiers: [1, 10, 30, 60, 98],
  },
  {
    key: 'into_the_dark',
    category: 'Exploration',
    name: 'Into the Dark',
    goal: 'Complete {n} (expedition|expeditions)',
    counters: ['expeditions'],
    // The drone price allows about 15 a month.
    tiers: [1, 5, 15, 40, 100],
  },
  {
    key: 'new_horizons',
    category: 'Exploration',
    name: 'New Horizons',
    goal: 'Found {n} (colony|colonies)',
    counters: ['colonies'],
    tiers: [1, 2, 4, 6, 8],
  },
  {
    key: 'first_strike',
    category: 'Combat',
    name: 'First Strike',
    goal: 'Win {n} (attack|attacks)',
    counters: ['attacks_won'],
    tiers: [1, 5, 25, 100, 400],
  },
  {
    key: 'hold_the_line',
    category: 'Combat',
    name: 'Hold the Line',
    goal: 'Repel {n} (attack|attacks) on your stations',
    counters: ['defenses_won'],
    tiers: [1, 5, 25, 100, 400],
  },
  {
    key: 'scrap_maker',
    category: 'Combat',
    name: 'Scrap Maker',
    goal: 'Destroy {n} enemy ships',
    counters: ['ships_destroyed'],
    tiers: [5, 50, 400, 2_500, 15_000],
  },
  {
    key: 'plunder',
    category: 'Combat',
    name: 'Plunder',
    goal: 'Bring home {n} looted resources',
    counters: ['looted'],
    tiers: [250, 2_500, 20_000, 120_000, 600_000],
  },
  {
    key: 'untouched',
    category: 'Combat',
    name: 'Untouched',
    goal: 'Win {n} (battle|battles) without losing a ship',
    counters: ['flawless_wins'],
    tiers: [1, 5, 20, 75, 250],
  },
  {
    key: 'station_breaker',
    category: 'Combat',
    name: 'Station Breaker',
    goal: 'Destroy {n} enemy (station|stations)',
    counters: ['stations_destroyed'],
    tiers: [1, 3, 10, 25, 75],
  },
  {
    key: 'comrade_in_arms',
    category: 'Alliance',
    name: 'Comrade in Arms',
    goal: 'Send {n} (fleet|fleets) to defend allies',
    counters: ['allies_defended'],
    tiers: [1, 5, 20, 75, 250],
  },
  {
    key: 'full_spectrum',
    category: 'Feats',
    name: 'Full Spectrum',
    goal: 'Deliver all five resources',
    counters: [
      'mined_carbon',
      'mined_titanium',
      'mined_hydrogenium',
      'mined_kyber_crystal',
      'mined_astatine',
    ],
    tiers: [1],
  },
  {
    key: 'briefed',
    category: 'Feats',
    name: 'Briefed',
    goal: 'Finish every briefing chapter',
    counters: ['max_briefing_chapter'],
    tiers: [2],
  },
  {
    key: 'overflow',
    category: 'Feats',
    name: 'Overflow',
    goal: 'Lose {n} resources to a full storage',
    counters: ['resources_lost'],
    tiers: [10_000],
  },
  {
    key: 'lone_wolf',
    category: 'Feats',
    name: 'Lone Wolf',
    goal: 'Win an attack with a single ship',
    counters: ['lone_wins'],
    tiers: [1],
  },
  {
    key: 'wipeout',
    category: 'Feats',
    name: 'Wipeout',
    goal: 'Lose a whole fleet of 5 or more ships in one attack',
    counters: ['fleets_lost'],
    tiers: [1],
  },
  {
    key: 'not_today',
    category: 'Feats',
    name: 'Not Today',
    goal: 'Survive an attack with under 10% integrity',
    counters: ['narrow_escapes'],
    tiers: [1],
  },
  {
    key: 'payback',
    category: 'Feats',
    name: 'Payback',
    goal: 'Beat a player within a day of their attack on you',
    counters: ['paybacks'],
    tiers: [1],
  },
  {
    key: 'phoenix',
    category: 'Feats',
    name: 'Phoenix',
    goal: 'Found a new station after losing your last one',
    counters: ['restarts'],
    tiers: [1],
  },
  {
    key: 'fortress',
    category: 'Feats',
    name: 'Fortress',
    goal: 'Max out all four defenses of one station',
    counters: ['fortresses'],
    tiers: [1],
  },
  {
    key: 'gatecrasher',
    category: 'Feats',
    name: 'Gatecrasher',
    goal: 'Bring home salvage from an Ancient Gate',
    counters: ['ancient_gate_salvaged'],
    tiers: [1],
  },
  {
    key: 'ark_raider',
    category: 'Feats',
    name: 'Ark Raider',
    goal: 'Bring home salvage from a Derelict Ark',
    counters: ['derelict_ark_salvaged'],
    tiers: [1],
  },
  {
    key: 'sphere_splinter',
    category: 'Feats',
    name: 'Sphere Splinter',
    goal: 'Bring home salvage from a Dyson Fragment',
    counters: ['dyson_fragment_salvaged'],
    tiers: [1],
  },
];

export const TIER_NAMES = ['I', 'II', 'III', 'IV', 'V'] as const;

/** "Repel 5 attacks on your stations" for tier 1 to 5. */
export function achievementGoal(definition: AchievementDefinition, tier: number): string {
  const target = definition.tiers[tier - 1] ?? 0;
  return definition.goal
    .replace('{n}', target.toLocaleString('en-US'))
    .replace(/\(([^|)]*)\|([^)]*)\)/, (_, one: string, many: string) =>
      target === 1 ? one : many
    );
}

/** "Fuel Line III"; a feat has no number. */
export const achievementTitle = (definition: AchievementDefinition, tier: number): string =>
  definition.category === 'Feats'
    ? definition.name
    : `${definition.name} ${TIER_NAMES[tier - 1] ?? tier}`;
