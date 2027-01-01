import type { ResourceMap } from '@orions-frontier/shared';
import { VOYAGER_DRONE } from './spacecrafts.js';

/**
 * Every launch doubles the price of the account's next drone; every 48 hours it halves again. So
 * drones can be sent in a burst, but in the long run the map grows by one sector per 48 hours and
 * player at the base price.
 */
export const DRONE_PRICE = {
  HALVES_AFTER_MS: 48 * 3_600_000,
  /** From this many doublings on, the sixth drone in a row, a drone costs Kyber Crystal too. */
  KYBER_FROM_STEP: 5,
  KYBER: 1_000,
} as const;

/** What the next drone costs, given when the price is back at its base (null: it is). */
export function dronePrice(baseAt: Date | null, now: Date) {
  const left = Math.max(0, (baseAt?.getTime() ?? 0) - now.getTime());
  const step = Math.ceil(left / DRONE_PRICE.HALVES_AFTER_MS);
  const factor = 2 ** step;
  const { hydrogenium, carbon, titanium } = VOYAGER_DRONE.costs;
  const costs: ResourceMap = {
    hydrogenium: hydrogenium * factor,
    carbon: carbon * factor,
    titanium: titanium * factor,
  };
  if (step >= DRONE_PRICE.KYBER_FROM_STEP) {
    costs.kyber_crystal = DRONE_PRICE.KYBER * 2 ** (step - DRONE_PRICE.KYBER_FROM_STEP);
  }
  return {
    costs,
    /** How many times the price has doubled. */
    step,
    factor,
    halvesAt:
      step > 0 ? new Date(now.getTime() + left - (step - 1) * DRONE_PRICE.HALVES_AFTER_MS) : null,
  };
}

/** When the price is back at its base after one more launch; a running timer keeps running. */
export const dronePriceBaseAfterLaunch = (baseAt: Date | null, now: Date): Date =>
  new Date(Math.max(baseAt?.getTime() ?? 0, now.getTime()) + DRONE_PRICE.HALVES_AFTER_MS);
