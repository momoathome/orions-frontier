import { requireSpacecraft, TRAVEL_SPEED_FACTOR } from '@orions-frontier/game-config';

/** From the rocks right beside a new station to the far end of a good scanner. */
export const MINING_DISTANCES = [250, 500, 1_000, 2_000] as const;

/** One ship without research: the flight out and back plus the time to fill its hold. */
export function miningYield(shipKey: string, distance: number) {
  const { cargo, miningRate, speed } = requireSpacecraft(shipKey);
  const hours = (2 * distance) / (speed * TRAVEL_SPEED_FACTOR) + cargo / miningRate;
  return { minutes: Math.round(hours * 60), perHour: Math.round(cargo / hours) };
}
