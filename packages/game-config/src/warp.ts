/** World units a ship of speed 1 covers per hour; shared so clients show the same flight times. */
export const TRAVEL_SPEED_FACTOR = 80;

/** Warp Drive: the flight takes half the time for Hydrogenium paid at departure. */
export const WARP = {
  SPEED: 2,
  /** Per crew place and 1,000 world units of one leg; crew stands for hull size. */
  HYDROGENIUM_PER_CREW_PER_1000: 3,
  /** Departure dialogs tick warp by default from this one-way flight time on. */
  AUTO_MINUTES: 15,
} as const;

/**
 * Hydrogenium to warp `crew` over `distance`. Round trips pay both legs at departure, so ships
 * that come back never need fuel away from home.
 */
export const warpCost = (distance: number, crew: number, legs: 1 | 2): number =>
  Math.ceil((legs * distance * crew * WARP.HYDROGENIUM_PER_CREW_PER_1000) / 1000);
