import type { RouteLocationRaw } from 'vue-router';

// Checked for color blindness and contrast on `ui-card`; numbers next to the marks carry the values.
export const PLAYERS_COLOR = '#2a9db0';
export const BOTS_COLOR = '#c98500';
/** For what is neither, e.g. unknown or untouched. */
export const NEUTRAL_COLOR = '#6f849c';

export interface BarSeries {
  label: string;
  color: string;
}

export interface BarRow {
  key: string;
  label: string;
  to?: RouteLocationRaw;
  /** One per series, stacked in this order. */
  values: readonly number[];
  /** Text of the last column, see `extraHead`. */
  extra?: string;
  /** A remark under the label that calls for attention. */
  mark?: string;
}

/** The next 1, 2 or 5 times a power of ten that is at least `value`, so that axis labels are round. */
export function niceMax(value: number): number {
  if (value <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 5].find((step) => step * power >= value) ?? 10) * power;
}
