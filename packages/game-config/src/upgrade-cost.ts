import type { ResourceKey } from '@orions-frontier/shared';
import { resources } from './resources.js';

interface ResourceCostEntry {
  resourceKey: ResourceKey;
  baseAmount: number;
  unlocksAtLevel?: number; // resource is added to cost starting at this level
}

/** Shared by buildings and defense upgrades. */
export interface UpgradeCostConfig {
  resourceCosts: ResourceCostEntry[];
  /** Exponential scale factor applied per level (cost = base * factor^(targetLevel-1)) */
  factor: number;
  /** Growth of Kyber and Astatine per level after their unlock level, instead of `factor`. */
  rareFactor?: number;
}

/**
 * Costs of targetLevel: base * factor^(targetLevel-1), rounded to tens, at least 10. With a
 * `rareFactor`, a rare resource costs the same at its unlock level and grows slower after it.
 */
export function scaledUpgradeCosts(
  config: UpgradeCostConfig,
  targetLevel: number
): { resourceKey: ResourceKey; amount: number }[] {
  return config.resourceCosts
    .filter((entry) => entry.unlocksAtLevel === undefined || targetLevel >= entry.unlocksAtLevel)
    .map((entry) => {
      const unlock = entry.unlocksAtLevel ?? 1;
      const multiplier =
        config.rareFactor && resources[entry.resourceKey].rarity === 'rare'
          ? config.factor ** (unlock - 1) * config.rareFactor ** (targetLevel - unlock)
          : config.factor ** (targetLevel - 1);
      return {
        resourceKey: entry.resourceKey,
        amount: Math.max(10, Math.round((entry.baseAmount * multiplier) / 10) * 10),
      };
    });
}
