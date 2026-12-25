import type { AchievementKey } from '@orions-frontier/shared';

/** Line icons on a 24 × 24 grid; the five resources show their picture instead. */
export const MEDAL_ICONS: Record<AchievementKey, { path: string } | { image: string }> = {
  black_gold: { image: '/assets/resources/carbon.png' },
  hull_stock: { image: '/assets/resources/titanium.png' },
  fuel_line: { image: '/assets/resources/hydrogenium.png' },
  kyber_vein: { image: '/assets/resources/kyber_crystal.png' },
  star_salt: { image: '/assets/resources/astatine.png' },
  round_trip: { path: 'M5 8h11l-3-3M19 16H8l3 3' },
  picked_clean: { path: 'M5 9l5-5 7 2 3 7-5 7-8-1-3-5zM9 9l2 3-1 4M14 8l-1 3 3 2' },
  salvage_rights: { path: 'M4 20l7-7M9 4l3 3-2 2 5 5 2-2 3 3M14 4l6 6M6 7l3 3' },
  autopilot: { path: 'M12 3v3M6 9h12v8H6zM9 13h.1M15 13h.1M3 12v3M21 12v3M9 20h6' },
  supply_lines: { path: 'M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19h.1M17 19h.1' },
  warp_speed: { path: 'M3 12h8M5 7h7M5 17h7M13 5l8 7-8 7 3-7z' },
  foundation: { path: 'M4 20h16M6 20V10l6-6 6 6v10M10 20v-6h4v6' },
  reactor_heart: { path: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 9a3 3 0 100 6 3 3 0 000-6z' },
  deep_vaults: { path: 'M4 8l8-4 8 4v11H4zM8 19v-7h8v7M8 15h8' },
  watchful_eye: {
    path: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  },
  bulwark: { path: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM12 8v8M8 12h8' },
  shipwright: { path: 'M12 2c4 4 4 9 3 13H9C8 11 8 6 12 2zM9 12l-4 5 4-1M15 12l4 5-4-1M11 19h2' },
  drill_sergeant: { path: 'M4 9h9v6H4zM13 10l7 2-7 2M7 9V5M7 15v4' },
  strike_wing: { path: 'M12 3l3 9 6 5-7-1-2 5-2-5-7 1 6-5z' },
  heavy_metal: { path: 'M3 13l5-5h8l5 5-4 5H7zM9 8V4h6v4M9 13h6' },
  curious_mind: { path: 'M9 3h6M10 3v6l-5 9c-1 2 0 3 2 3h10c2 0 3-1 2-3l-5-9V3M8 15h8' },
  into_the_dark: { path: 'M12 3a9 9 0 100 18 9 9 0 000-18zM15.5 8.5l-2 5-5 2 2-5z' },
  new_horizons: { path: 'M3 18h18M12 18V6M12 6l7 3-7 3M6 18a6 6 0 0112 0' },
  first_strike: { path: 'M5 19L19 5M14 5h5v5M5 14v5h5' },
  hold_the_line: { path: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM9 12l2 2 4-4' },
  scrap_maker: { path: 'M12 2v5M12 17v5M2 12h5M17 12h5M12 8a4 4 0 100 8 4 4 0 000-8z' },
  plunder: { path: 'M4 10h16v10H4zM4 10l2-5h12l2 5M12 12v4' },
  untouched: { path: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z' },
  station_breaker: { path: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM13 4l-3 6 4 3-3 7' },
  comrade_in_arms: {
    path: 'M8 11a3 3 0 100-6 3 3 0 000 6zM16 11a3 3 0 100-6 3 3 0 000 6zM3 19c0-4 2-6 5-6s4 2 4 4c0-2 1-4 4-4s5 2 5 6',
  },
  full_spectrum: { path: 'M4 18L12 4l8 14zM8 18l4-7 4 7' },
  briefed: { path: 'M6 3h12v18l-6-4-6 4zM9 8h6M9 12h6' },
  overflow: { path: 'M5 9h14v11H5zM8 9V5M12 9V3M16 9V5' },
  lone_wolf: { path: 'M12 3l5 16-5-4-5 4z' },
  wipeout: { path: 'M5 5l14 14M19 5L5 19' },
  not_today: { path: 'M12 20S4 15 4 9a4 4 0 018-1 4 4 0 018 1c0 6-8 11-8 11z' },
  payback: { path: 'M4 9h11a5 5 0 010 10H9M4 9l4-4M4 9l4 4' },
  phoenix: { path: 'M12 21c-5-3-6-8-3-12 0 3 2 3 2 0 0-2 0-4 2-6 0 5 6 7 4 13-1 3-3 4-5 5z' },
  fortress: { path: 'M4 21V8h3V5h3v3h4V5h3v3h3v13zM10 21v-5h4v5' },
  gatecrasher: { path: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7a5 5 0 100 10 5 5 0 000-10z' },
  ark_raider: { path: 'M3 13h18l-3 6H6zM7 13V8h10v5M11 8V4h2v4' },
  sphere_splinter: { path: 'M4 15a9 9 0 0114-9M12 8a4 4 0 014 4M7 20l3-4M15 20l-1-5M20 15l-4-1' },
};

export interface MedalPalette {
  color: string;
  light: string;
  dark: string;
}

const FEAT: MedalPalette = { color: '#6fe0a8', light: '#e4fff2', dark: '#114433' };
const TIERS: readonly MedalPalette[] = [
  { color: '#8ea6c0', light: '#e6f0fa', dark: '#2c3a4c' },
  { color: '#d08a55', light: '#ffe0c2', dark: '#4a2a18' },
  { color: '#4fd0e4', light: '#d9fbff', dark: '#0f3f4c' },
  { color: '#f2b840', light: '#fff1c4', dark: '#5a3a08' },
  { color: '#e26bff', light: '#fff0ff', dark: '#4a1466' },
];

export const medalPalette = (tier: number, feat: boolean): MedalPalette =>
  (feat ? undefined : TIERS[tier - 1]) ?? FEAT;
