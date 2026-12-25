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
  salvage_rights: { path: 'M12 2v5M8 7h8M8 7l-5 6 3 7M16 7l5 6-3 7M12 11l3.5 3.5L12 18l-3.5-3.5z' },
  autopilot: { path: 'M12 3v3M6 9h12v8H6zM9 13h.1M15 13h.1M3 12v3M21 12v3M9 20h6' },
  supply_lines: {
    path: 'M5 14a3 3 0 100 6 3 3 0 000-6zM19 4a3 3 0 100 6 3 3 0 000-6zM5 11c0-4 3-6 8-6M11 3l2 2-2 2M19 13c0 4-3 6-8 6M13 17l-2 2 2 2',
  },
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
  heavy_metal: { path: 'M12 2l3 5v4l6 5v3l-6-1-1 3h-4l-1-3-6 1v-3l6-5V7zM12 9v5M5 13V9M19 13V9' },
  curious_mind: { path: 'M9 3h6M10 3v6l-5 9c-1 2 0 3 2 3h10c2 0 3-1 2-3l-5-9V3M8 15h8' },
  into_the_dark: { path: 'M12 3a9 9 0 100 18 9 9 0 000-18zM15.5 8.5l-2 5-5 2 2-5z' },
  new_horizons: { path: 'M3 18h18M12 18V6M12 6l7 3-7 3M6 18a6 6 0 0112 0' },
  first_strike: { path: 'M4 4l16 16M20 4L4 20M13 17l4-4M7 13l4 4' },
  hold_the_line: { path: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM9 12l2 2 4-4' },
  scrap_maker: { path: 'M12 2v5M12 17v5M2 12h5M17 12h5M12 8a4 4 0 100 8 4 4 0 000-8z' },
  plunder: { path: 'M4 10h16v10H4zM4 10l2-5h12l2 5M12 12v4' },
  untouched: { path: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z' },
  station_breaker: { path: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM13 4l-3 6 4 3-3 7' },
  comrade_in_arms: {
    path: 'M8 11a3 3 0 100-6 3 3 0 000 6zM16 11a3 3 0 100-6 3 3 0 000 6zM3 19c0-4 2-6 5-6s4 2 4 4c0-2 1-4 4-4s5 2 5 6',
  },
  full_spectrum: {
    path: 'M12 2.5a2.3 2.3 0 100 4.6 2.3 2.3 0 000-4.6zM19 8a2.3 2.3 0 100 4.6A2.3 2.3 0 0019 8zM16.4 16a2.3 2.3 0 100 4.6 2.3 2.3 0 000-4.6zM7.6 16a2.3 2.3 0 100 4.6 2.3 2.3 0 000-4.6zM5 8a2.3 2.3 0 100 4.6A2.3 2.3 0 005 8z',
  },
  briefed: { path: 'M6 3h12v18l-6-4-6 4zM9 8h6M9 12h6' },
  overflow: { path: 'M3 12v9h18v-9M6 17.5h5v-5H6zM13 17.5h5v-5h-5zM9.5 9h5V4h-5z' },
  lone_wolf: { path: 'M4 3l5 4h6l5-4v9l-4 4-4 5-4-5-4-4zM8.5 11.5l2 1M15.5 11.5l-2 1M11 17h2' },
  wipeout: {
    path: 'M12 3a8 8 0 00-8 8c0 3 1.5 4.5 3 5.5V20h10v-3.5c1.5-1 3-2.5 3-5.5a8 8 0 00-8-8zM9 10a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM15 10a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM10.5 20v-2.5M13.5 20v-2.5',
  },
  not_today: { path: 'M12 20S4 15 4 9a4 4 0 018-1 4 4 0 018 1c0 6-8 11-8 11z' },
  payback: { path: 'M4 9h11a5 5 0 010 10H9M4 9l4-4M4 9l4 4' },
  phoenix: { path: 'M12 21c-5-3-6-8-3-12 0 3 2 3 2 0 0-2 0-4 2-6 0 5 6 7 4 13-1 3-3 4-5 5z' },
  fortress: { path: 'M4 21V8h3V5h3v3h4V5h3v3h3v13zM10 21v-5h4v5' },
  gatecrasher: {
    path: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 1.5V4M12 20v2.5M1.5 12H4M20 12h2.5M12 7.5l3.5 8-3.5-2-3.5 2z',
  },
  ark_raider: { path: 'M3 13h18l-3 6H6zM7 13V8h10v5M11 8V4h2v4' },
  sphere_splinter: {
    path: 'M20 8a9 9 0 10-8 13M3.5 13c3 1.5 5.5 2 8.5 2M12 3c-3 3-4 8-3 17M15 14l5-2 1 5-4 4z',
  },
};

export interface MedalPalette {
  color: string;
  light: string;
  dark: string;
}

const FEAT: MedalPalette = { color: '#6fe0a8', light: '#e4fff2', dark: '#114433' };
const TIERS: readonly MedalPalette[] = [
  { color: '#d08a55', light: '#ffe0c2', dark: '#4a2a18' },
  { color: '#8ea6c0', light: '#e6f0fa', dark: '#2c3a4c' },
  { color: '#4fd0e4', light: '#d9fbff', dark: '#0f3f4c' },
  { color: '#f2b840', light: '#fff1c4', dark: '#5a3a08' },
  { color: '#e26bff', light: '#fff0ff', dark: '#4a1466' },
];

export const medalPalette = (tier: number, feat: boolean): MedalPalette =>
  (feat ? undefined : TIERS[tier - 1]) ?? FEAT;
