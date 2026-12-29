import type { RouteLocationRaw } from 'vue-router';
import type { OwnerShare } from '@orions-frontier/shared';

// Checked for color blindness and contrast on `ui-card`; numbers next to the marks carry the values.
export const PLAYERS_COLOR = '#2a9db0';
export const BOTS_COLOR = '#c98500';
/** For what is neither, e.g. unknown or untouched. */
export const NEUTRAL_COLOR = '#6f849c';
/** Players and bots at the same thing. */
export const BOTH_COLOR = '#a678d8';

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
  /** What stands next to the bar instead of the plain values. */
  cells?: readonly string[];
  /** Texts of the last columns, see `extraHeads`; a note stands in small letters below. */
  extras: readonly (string | { text: string; note: string })[];
  /** A remark under the label that calls for attention. */
  mark?: string;
}

export const OWNER_SERIES: readonly BarSeries[] = [
  { label: 'Players', color: PLAYERS_COLOR },
  { label: 'Bots', color: BOTS_COLOR },
];

/** Who shares in it, a row for each case; they add up to the total. */
export const shareRows = (
  { total, playersOnly, botsOnly, both, neither }: OwnerShare,
  neitherLabel: string
): BarRow[] =>
  [
    { key: 'players', label: 'Players only', value: playersOnly },
    { key: 'bots', label: 'Bots only', value: botsOnly },
    { key: 'both', label: 'Both', value: both },
    { key: 'neither', label: neitherLabel, value: neither },
  ].map(({ value, ...row }) => ({
    ...row,
    values: [value],
    extras: [total > 0 ? `${((value / total) * 100).toFixed(1)}%` : '–'],
  }));

/** Room of the smallest segment in pixels, the gap to the next one included. */
const MIN_SEGMENT = 6;
const GAP = 2;

/**
 * Where the stacked segments of a bar stand, as CSS lengths in a row in which `longest` fills the
 * width. Every value above zero stays visible, however small its share is.
 */
export function barSegments(values: readonly number[], longest: number) {
  const scale = `(100% - ${MIN_SEGMENT * values.length}px)`;
  const spans = values.map((value) =>
    value === 0 ? '0px' : `max(${MIN_SEGMENT}px, ${value / longest} * ${scale})`
  );
  return values.flatMap((value, index) =>
    value === 0
      ? []
      : [
          {
            index,
            style: {
              x: `calc(${['0px', ...spans.slice(0, index)].join(' + ')})`,
              width: `calc(${spans[index]} - ${GAP}px)`,
            },
          },
        ]
  );
}

/** The next 1, 2 or 5 times a power of ten that is at least `value`, so that axis labels are round. */
export function niceMax(value: number): number {
  if (value <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 5].find((step) => step * power >= value) ?? 10) * power;
}
