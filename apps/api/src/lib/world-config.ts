import { TRAVEL_SPEED_FACTOR } from '@orions-frontier/game-config';

/** Public default for development and tests; production sets its own so maps cannot be precomputed. */
export const DEV_WORLD_SEED = 'orions-frontier-v8';

/** Read on use, not on import: index.ts loads .env only after this module is imported. */
export function worldSeed(): string {
  const seed = process.env['WORLD_SEED'];
  if (seed) return seed;
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('WORLD_SEED is required in production');
  }
  return DEV_WORLD_SEED;
}

export const WORLD_CONFIG = {
  CHUNK_SIZE: 1000,
  INITIAL_SECTOR_RADIUS: 1,

  SECTOR: {
    WIDTH: 8_000,
    HEIGHT: 8_000,
    SLOTS: { MIN: 6, MAX: 8 },
    /** Least distance between two slots, so neighbors and their fields keep apart. */
    SLOT_SPACING: 2_200,
    /** Asteroid-free radius around a slot; covers the starter pocket (MAX_DIST + min distance). */
    SAFE_SPAWN_RADIUS: 650,
    /** Field, background and wreck objects keep this far from a slot; only its pocket lies closer. */
    CLEARANCE_RADIUS: 800,
  },

  ASTEROID_MIN_DISTANCE: 200,
  VEIN_COUNT: {
    small: { min: 1, max: 2 },
    medium: { min: 2, max: 2 },
    large: { min: 2, max: 3 },
    massive: { min: 3, max: 3 },
  },
  ASTEROID_RESOURCE_AMOUNT: {
    small: { min: 2_700, max: 4_800 },
    medium: { min: 12_000, max: 21_000 },
    // Small and medium stay starter-sized; the reserve for the midgame lies in large and massive.
    large: { min: 200_000, max: 300_000 },
    massive: { min: 500_000, max: 800_000 },
  },
  VEIN_WEIGHTS: { primary: 0.7, secondary: 0.25, trace: 0.05 },

  BACKGROUND_RESOURCES: [
    { resource: 'carbon', weight: 40 },
    { resource: 'titanium', weight: 40 },
    { resource: 'hydrogenium', weight: 20 },
  ] as const,
  FIELD_BASE_RESOURCES: [
    { resource: 'carbon', weight: 20 },
    { resource: 'titanium', weight: 20 },
    { resource: 'hydrogenium', weight: 20 },
  ] as const,
  /** Side and trace veins of field asteroids: Kyber and Astatine beside the base resources. */
  FIELD_SECONDARY_RESOURCES: [
    { resource: 'carbon', weight: 20 },
    { resource: 'titanium', weight: 20 },
    { resource: 'hydrogenium', weight: 20 },
    { resource: 'kyber_crystal', weight: 6 },
    { resource: 'astatine', weight: 2 },
  ] as const,
  BACKGROUND_SIZE_WEIGHTS: { small: 60, medium: 40, large: 0, massive: 0 },
  /**
   * Field asteroids grow with the distance to the nearest slot: small and medium in the start
   * circle, large from Scanner 3 (2,000) on. Massive ones stand alone, see `MASSIVE`.
   */
  FIELD_SIZE_BY_DISTANCE: [
    { upTo: 1_600, weights: { small: 45, medium: 55, large: 0, massive: 0 } },
    { upTo: 2_400, weights: { small: 5, medium: 30, large: 65, massive: 0 } },
    { upTo: Infinity, weights: { small: 0, medium: 15, large: 85, massive: 0 } },
  ],
  /**
   * Massive asteroids lie alone, far from every slot: nothing else within `CLEAR_RADIUS`, no other
   * massive within `SPACING`, also across sector borders.
   */
  MASSIVE: {
    COUNT: { MIN: 3, MAX: 4 },
    MIN_SLOT_DISTANCE: 1_800,
    CLEAR_RADIUS: 600,
    SPACING: 2_400,
  },
  RARE_FIELD_SIZE_WEIGHTS: { small: 40, medium: 50, large: 10, massive: 0 },
  DISTRIBUTION: {
    ASTEROIDS_PER_FIELD: 22,
    FIELD_COUNTS: [6, 7, 8],
    // Thin, so the fields between the slots read as fields.
    BACKGROUND_BY_FIELD_COUNT: { 6: 54, 7: 45, 8: 34 },
  },
  /** One rare cloud on every point where four sectors meet; each sector keeps its quarter. */
  CORNER_FIELD: { RADIUS: 1_100, ASTEROIDS: { MIN: 10, MAX: 14 } },
  /** Every slot has at least `SLOT_RARE_MIN` of each rare resource this near: Scanner 5. */
  SLOT_RARE_RADIUS: 3_000,
  /** Fields lie between the slots, so the weakest slot would otherwise see almost none. */
  SLOT_RARE_MIN: { kyber_crystal: 30_000, astatine: 15_000 },
  SLOT_RARE_SIZE_WEIGHTS: { small: 0, medium: 1, large: 0, massive: 0 },

  /** Salvage targets the generator places; starting values, to be checked in playtests. */
  WRECKS: {
    /** Freighters per sector, also in the starting world. */
    FREIGHTERS: { MIN: 0, MAX: 4 },
    FREIGHTER_SIZES: [
      { size: 'small', weight: 60, amount: { min: 5_000, max: 15_000 } },
      { size: 'medium', weight: 30, amount: { min: 15_000, max: 40_000 } },
      { size: 'large', weight: 10, amount: { min: 40_000, max: 100_000 } },
    ],
    FREIGHTER_CLASSES: { normal: 70, rare: 25, very_rare: 5 },
    /** Ruin and megastructure only lie outside the starting world and never together. */
    RUIN: { CHANCE: 0.09, AMOUNT: { min: 90_000, max: 110_000 }, CLEAR_RADIUS: 1_200 },
    MEGASTRUCTURE: {
      CHANCE: 0.02,
      AMOUNT: { min: 375_000, max: 425_000 },
      CLEAR_RADIUS: 1_500,
      /** The gate stands alone: its sector has 1–2 fields and half the background. */
      FIELDS: [2, 3],
      BACKGROUND: 22,
    },
    /** Share of a ruin's or megastructure's reserve in Kyber and Astatine. */
    LANDMARK_RARE_SHARE: 0.5,
    /** Astatine's weight against its slot in a wreck: it never outweighs Kyber beside it. */
    ASTATINE_WEIGHT: 0.4,
  },

  TRAVEL_SPEED_FACTOR,

  STARTER_POCKET: {
    MIN_DIST: 180,
    MAX_DIST: 420,
    GUARANTEED: [
      { primaryResource: 'carbon', size: 'medium' },
      { primaryResource: 'titanium', size: 'medium' },
      { primaryResource: 'carbon', size: 'small' },
      { primaryResource: 'titanium', size: 'small' },
      { primaryResource: 'hydrogenium', size: 'small' },
    ],
  },
} as const;
