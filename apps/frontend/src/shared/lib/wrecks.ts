const VARIANTS = [0, 1, 2] as const;
export type WreckVariant = (typeof VARIANTS)[number];

interface Point {
  x: number;
  y: number;
}

/**
 * Stable number per wreck from its generated position, not its id: live ids are random per
 * generation, while the same world seed always yields the same positions.
 */
export const wreckSeed = ({ x, y }: Point): number =>
  (Math.imul(Math.round(x), 73_856_093) ^ Math.imul(Math.round(y), 19_349_663)) >>> 0;

/** Look of a wreck, 0–2; every client draws and names it the same. */
export const wreckVariant = (at: Point): WreckVariant => VARIANTS[wreckSeed(at) % 3] ?? 0;

/** The three superstructures behind kind `megastructure`, in variant order. */
export const SUPERSTRUCTURE_NAMES = ['Ancient Gate', 'Derelict Ark', 'Dyson Fragment'] as const;

const KIND_LABELS: Record<string, string> = {
  asteroid: 'Asteroid',
  debris: 'Debris',
  freighter: 'Freighter wreck',
  ruin: 'Station ruin',
};

export const asteroidKindLabel = (kind: string, at: Point): string =>
  kind === 'megastructure'
    ? SUPERSTRUCTURE_NAMES[wreckVariant(at)]
    : (KIND_LABELS[kind] ?? 'Asteroid');
