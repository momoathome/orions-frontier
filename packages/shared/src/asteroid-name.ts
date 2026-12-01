import type { AsteroidKind, AsteroidSize } from './asteroid.js';

const VARIANTS = [0, 1, 2] as const;
export type WreckVariant = (typeof VARIANTS)[number];

interface Point {
  x: number;
  y: number;
}

/**
 * Stable number per asteroid or wreck from its generated position, not its id: live ids are random
 * per generation, while the same world seed always yields the same positions.
 */
export const wreckSeed = ({ x, y }: Point): number =>
  (Math.imul(Math.round(x), 73_856_093) ^ Math.imul(Math.round(y), 19_349_663)) >>> 0;

/** Look of a wreck, 0–2; every client draws and names it the same. */
export const wreckVariant = (at: Point): WreckVariant => VARIANTS[wreckSeed(at) % 3] ?? 0;

/** The three superstructures behind kind `megastructure`, in variant order. */
export const SUPERSTRUCTURE_NAMES = ['Ancient Gate', 'Derelict Ark', 'Dyson Fragment'] as const;

/** Wreck names by kind, in variant order (the shapes in the map's wreck-shape.ts). */
export const WRECK_NAMES = {
  freighter: ['Container hauler wreck', 'Tanker wreck', 'Bulk carrier wreck'],
  ruin: ['Ring station ruin', 'Outpost ruin', 'Habitat ruin'],
  megastructure: SUPERSTRUCTURE_NAMES,
} as const satisfies Record<string, readonly [string, string, string]>;

// No I or O, so a code never reads as a digit.
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Asteroid code in the style of the old browser game ("XkmeQa4520"): two letters, the size
 * (sm, me, la, ma), two letters and a number, here drawn from the position instead of at random.
 */
function asteroidCode(size: AsteroidSize, at: Point): string {
  // Mix the seed (murmur3 finalizer) so neighbouring positions get unrelated codes.
  let h = wreckSeed(at);
  h = Math.imul(h ^ (h >>> 16), 0x85eb_ca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2_ae35);
  h = (h ^ (h >>> 16)) >>> 0;
  const letter = (shift: number) => LETTERS[(h >>> shift) % LETTERS.length];
  const number = 100 + ((Math.imul(h, 0x2545_f491) >>> 0) % 900);
  return `${letter(0)}${letter(5)}${size.slice(0, 2)}${letter(10)}${letter(15)}-${number}`;
}

/** Display name of an asteroid, wreck or debris field. Deterministic, so server and client agree. */
export function asteroidName(asteroid: Point & { kind: AsteroidKind; size: AsteroidSize }): string {
  switch (asteroid.kind) {
    case 'asteroid':
      return asteroidCode(asteroid.size, asteroid);
    case 'debris':
      return 'Debris field';
    default:
      return WRECK_NAMES[asteroid.kind][wreckVariant(asteroid)];
  }
}
