import { resources } from '@orions-frontier/game-config';
import {
  resourceKeys,
  type ResourceKey,
  type StationIncome,
  type UserResourceSummary,
} from '@orions-frontier/shared';

const FULL_SOON_HOURS = 6;

/**
 * One row per resource the header shows (researched, stored or earned), in its order, with the
 * hours until mining fills its storage.
 */
export function forecastStorage(
  summary: UserResourceSummary,
  income: StationIncome,
  visibleResources: readonly ResourceKey[]
) {
  const { perHour, inTransit } = income;
  return resourceKeys
    .filter(
      (key) =>
        (summary.resources[key] !== undefined && visibleResources.includes(key)) ||
        (summary.resources[key] ?? 0) > 0 ||
        (perHour[key] ?? 0) > 0
    )
    .map((key) => {
      const stock = summary.resources[key] ?? 0;
      const rate = perHour[key] ?? 0;
      const free = summary.storageCapacity - stock;
      const hoursToFull = rate > 0 && free > 0 ? free / rate : null;
      return {
        key,
        name: resources[key].name,
        image: resources[key].image,
        rate,
        stock,
        capacity: summary.storageCapacity,
        fill: summary.storageCapacity > 0 ? Math.min(1, stock / summary.storageCapacity) : 0,
        inTransit: inTransit[key] ?? 0,
        full: free <= 0,
        hoursToFull,
        fullSoon: hoursToFull !== null && hoursToFull < FULL_SOON_HOURS,
      };
    });
}
