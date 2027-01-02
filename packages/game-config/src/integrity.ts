/** Integrity of a station without Structural Reinforcement. */
export const BASE_STATION_INTEGRITY = 100;
const REGENERATION_INTERVAL_MS = 60 * 60 * 1_000;

/** Stored integrity plus +1 per full hour since the last change up to the owner's maximum. */
export const currentIntegrity = (
  stored: number,
  updatedAt: Date,
  now: Date,
  max = BASE_STATION_INTEGRITY
): number =>
  Math.min(
    max,
    stored +
      Math.max(0, Math.floor((now.getTime() - updatedAt.getTime()) / REGENERATION_INTERVAL_MS))
  );

/** What outsiders see: the upper bound of the quarter the integrity falls into. */
export const coarseIntegrity = (integrity: number): number =>
  integrity <= 0 ? 0 : Math.ceil(integrity / 25) * 25;
