import type { Spread } from '@orions-frontier/shared';

/** Median and quartiles, interpolated between the two nearest values; null without values. */
export function spreadOf(values: readonly number[]): Spread {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (share: number): number => {
    const position = (sorted.length - 1) * share;
    const below = sorted[Math.floor(position)] ?? 0;
    const above = sorted[Math.ceil(position)] ?? 0;
    return below + (above - below) * (position % 1);
  };
  return sorted.length === 0 ? null : { low: at(0.25), median: at(0.5), high: at(0.75) };
}
