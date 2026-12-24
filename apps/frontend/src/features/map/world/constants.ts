import type { FleetSizeClass } from '@orions-frontier/shared';

// Renderer constants

/** Must match WORLD_CONFIG.CHUNK_SIZE in apps/api/src/lib/world-config.ts */
export const CHUNK_SIZE = 1000;

export const ZOOM_MIN = 0.06;
export const ZOOM_MAX = 4.0;
/** The map opens with everything this far around the station in view, whatever the window size. */
export const START_REACH = 700;
/** Zoom multiplier per mouse wheel tick */
export const ZOOM_STEP = 0.12;

/** Extra chunks to load beyond the visible viewport */
export const CHUNK_LOAD_MARGIN = 1;
/** Additional chunks to keep before triggering unload */
export const CHUNK_UNLOAD_MARGIN = 3;
/** Delay (ms) before chunk requests fire after camera movement stops */
export const CHUNK_DEBOUNCE_MS = 150;
/** Max chunk range per axis the API accepts */
export const MAX_CHUNK_AXIS = 15;

/** Minimum pointer movement (px) to be treated as a pan, not a click */
export const CLICK_MOVE_THRESHOLD = 10;

/** Asteroid visual radius per size category (world units): large reads at a glance, massive stands out. */
export const ASTEROID_SIZE_RADIUS: Record<string, number> = {
  small: 14,
  medium: 24,
  large: 48,
  massive: 96,
};
/** Fallback radius for unknown size */
export const ASTEROID_DEFAULT_RADIUS = 8;

/** Grid line spacing in world units (for the background grid) */
export const GRID_WORLD_SIZE = 500;
/** Minimum grid spacing in screen pixels before the grid is hidden */
export const GRID_MIN_PX = 16;
/** Below this zoom the grid is hidden; the overview stays calm. */
export const GRID_MIN_ZOOM = 0.15;

/** Neutral grey for asteroids outside scanner range: composition unknown. */
export const UNSCANNED_ASTEROID_TINT = 0x9aa3b2;
/** Battle debris, the colour of the old debris-field marker. */
export const DEBRIS_TINT = 0xc5a7ff;

/** Ships drawn for a fleet of which only the size class is known. */
export const FLEET_CLASS_SHIPS: Record<FleetSizeClass, number> = {
  small: 5,
  medium: 25,
  large: 90,
  huge: 200,
};

/** Fleet colours: own attacks orange, defenders blue, fleets coming at you red. */
export const FLEET_COLOR = { ownAttack: 0xff9f1c, defender: 0x5aa9ff, hostile: 0xff5555 } as const;

/** Zoom range in which fleets turn from arrowheads into ship silhouettes. */
export const SILHOUETTE_ZOOM = [0.65, 0.95] as const;

/** 0 below the range, 1 above it, blending in between. */
export const fade = (zoom: number, [from, to]: readonly [number, number]): number =>
  Math.min(1, Math.max(0, (zoom - from) / (to - from)));
