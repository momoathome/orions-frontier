import { required } from '@orions-frontier/shared';
import type { AsteroidKind, AsteroidSize, ResourceKey, VeinType } from '@orions-frontier/shared';
import { WORLD_CONFIG } from '../world-config.js';
import type { SeededRng } from './rng.js';
import type { GeneratedAsteroid, GeneratedVein } from './types.js';

const { WRECKS } = WORLD_CONFIG;
const BASE: readonly ResourceKey[] = ['carbon', 'titanium', 'hydrogenium'];
const RARE: readonly ResourceKey[] = ['kyber_crystal', 'astatine'];
const VEIN_TYPES: readonly VeinType[] = ['primary', 'secondary', 'trace'];

export type FreighterClass = keyof typeof WRECKS.FREIGHTER_CLASSES;
export type LandmarkKind = Extract<AsteroidKind, 'ruin' | 'megastructure'>;

const shuffled = <T>(items: readonly T[], rng: SeededRng): T[] => {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = rng.nextInt(0, index);
    [result[index], result[other]] = [
      required(result[other], 'other'),
      required(result[index], 'index'),
    ];
  }
  return result;
};

/** Splits `amount` by the weights, largest vein first; the last vein takes the rounding rest. */
const veinsFor = (
  amount: number,
  weights: readonly { resourceKey: ResourceKey; weight: number }[]
): GeneratedVein[] => {
  const split = [...weights].sort((a, b) => b.weight - a.weight);
  const total = split.reduce((sum, entry) => sum + entry.weight, 0);
  let allocated = 0;
  return split.map(({ resourceKey, weight }, index) => {
    const share =
      index === split.length - 1 ? amount - allocated : Math.round((amount * weight) / total);
    allocated += share;
    return {
      veinType: required(VEIN_TYPES[Math.min(index, VEIN_TYPES.length - 1)], 'veinType'),
      resourceKey,
      remainingAmount: share,
    };
  });
};

/** Falling weights n, n-1, …, 1: the last vein still holds a real share, unlike a trace vein.
 *  Astatine, the scarcest resource, keeps only a fraction of its slot's weight. */
const falling = (resources: readonly ResourceKey[]) =>
  resources.map((resourceKey, index) => ({
    resourceKey,
    weight: (resources.length - index) * (resourceKey === 'astatine' ? WRECKS.ASTATINE_WEIGHT : 1),
  }));

const chunkOf = (x: number, y: number) => ({
  chunkX: Math.floor(x / WORLD_CONFIG.CHUNK_SIZE),
  chunkY: Math.floor(y / WORLD_CONFIG.CHUNK_SIZE),
});

const CLASSES: readonly FreighterClass[] = ['normal', 'rare', 'very_rare'];

function pickClass(rng: SeededRng): FreighterClass {
  const weight = (key: FreighterClass) => WRECKS.FREIGHTER_CLASSES[key];
  let roll = rng.next() * CLASSES.reduce((sum, key) => sum + weight(key), 0);
  return CLASSES.find((key) => (roll -= weight(key)) < 0) ?? 'normal';
}

/** A freighter's resources by class: normal holds the three base resources, rare trades one base
 *  resource for Kyber and/or Astatine, very rare holds only those two. */
export function freighterResources(freighterClass: FreighterClass, rng: SeededRng): ResourceKey[] {
  if (freighterClass === 'normal') return shuffled(BASE, rng);
  if (freighterClass === 'very_rare') return shuffled(RARE, rng);
  const rare = shuffled(RARE, rng).slice(0, rng.nextInt(1, 2));
  return [...rare, ...shuffled(BASE, rng).slice(0, 2)];
}

export function buildFreighter(
  x: number,
  y: number,
  rng: SeededRng,
  startingWorld: boolean
): GeneratedAsteroid {
  let roll = rng.next() * WRECKS.FREIGHTER_SIZES.reduce((sum, entry) => sum + entry.weight, 0);
  const sizeEntry = required(
    WRECKS.FREIGHTER_SIZES.find((entry) => (roll -= entry.weight) < 0) ?? WRECKS.FREIGHTER_SIZES[0],
    'freighter size'
  );
  const amount = rng.nextInt(sizeEntry.amount.min, sizeEntry.amount.max);
  // The starting world keeps its base-resource character.
  const freighterClass = startingWorld ? 'normal' : pickClass(rng);
  return {
    x,
    y,
    ...chunkOf(x, y),
    size: sizeEntry.size,
    kind: 'freighter',
    veins: veinsFor(amount, falling(freighterResources(freighterClass, rng))),
  };
}

/** Ruin: one rare resource holds most of it. Megastructure: both, with every base resource. */
export function buildLandmark(
  kind: LandmarkKind,
  x: number,
  y: number,
  rng: SeededRng
): GeneratedAsteroid {
  const config = kind === 'ruin' ? WRECKS.RUIN : WRECKS.MEGASTRUCTURE;
  const amount = rng.nextInt(config.AMOUNT.min, config.AMOUNT.max);
  const rareShare = WRECKS.LANDMARK_RARE_SHARE;
  const rare = shuffled(RARE, rng).slice(0, kind === 'ruin' ? 1 : 2);
  const base = shuffled(BASE, rng).slice(0, kind === 'ruin' ? 2 : 3);
  const weigh = (resources: ResourceKey[], share: number) =>
    falling(resources).map((entry, _, all) => ({
      resourceKey: entry.resourceKey,
      weight: (share * entry.weight) / all.reduce((sum, item) => sum + item.weight, 0),
    }));
  const size: AsteroidSize = kind === 'ruin' ? 'large' : 'massive';
  return {
    x,
    y,
    ...chunkOf(x, y),
    size,
    kind,
    veins: veinsFor(amount, [...weigh(rare, rareShare), ...weigh(base, 1 - rareShare)]),
  };
}

/** Which landmark a sector holds, from its own strand; none in the starting world. */
export function rollLandmark(rng: SeededRng, startingWorld: boolean): LandmarkKind | null {
  const roll = rng.next();
  if (startingWorld) return null;
  if (roll < WRECKS.MEGASTRUCTURE.CHANCE) return 'megastructure';
  return roll < WRECKS.MEGASTRUCTURE.CHANCE + WRECKS.RUIN.CHANCE ? 'ruin' : null;
}
