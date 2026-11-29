import { required } from '@orions-frontier/shared';
import type { SectorFeatures, StarClass } from '@orions-frontier/shared';
import { WORLD_CONFIG } from '../world-config.js';
import { SeededRng } from './rng.js';
import type { Point } from './shapes.js';

/** Anything the star keeps clear of: a field, or the cleared area around a landmark wreck. */
export interface FeatureField {
  center: Point;
  extent: number;
}

interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Size follows color like real main-sequence stars: hot stars are large and rare. */
const STAR_CLASSES: readonly { starClass: StarClass; weight: number; radius: [number, number] }[] =
  [
    { starClass: 'red', weight: 40, radius: [140, 190] },
    { starClass: 'orange', weight: 25, radius: [190, 240] },
    { starClass: 'yellow', weight: 20, radius: [220, 270] },
    { starClass: 'white', weight: 10, radius: [270, 330] },
    { starClass: 'blue', weight: 5, radius: [320, 400] },
  ];
/** Gap that keeps the star visibly apart from fields and slots. */
const BODY_GAP = 300;
const ATTEMPTS = 48;
/** Sectors per side of a star block: one star per block keeps the map from glowing everywhere. */
const STAR_BLOCK = 2;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The block's own seed picks its star sector, so the result does not depend on generation order. */
const isStarSector = (sectorX: number, sectorY: number, worldSeed: string) => {
  const blockX = Math.floor(sectorX / STAR_BLOCK);
  const blockY = Math.floor(sectorY / STAR_BLOCK);
  const rng = new SeededRng(`${worldSeed}:star:${blockX}:${blockY}`);
  const host = rng.nextInt(0, STAR_BLOCK ** 2 - 1);
  return (
    sectorX - blockX * STAR_BLOCK === host % STAR_BLOCK &&
    sectorY - blockY * STAR_BLOCK === Math.floor(host / STAR_BLOCK)
  );
};

/**
 * Scenery from its own seed strands, so asteroids and slots stay as they are: one star per 2×2
 * sector block. It never covers a slot's starter pocket.
 */
export function generateSectorFeatures(
  sectorX: number,
  sectorY: number,
  worldSeed: string,
  bounds: Bounds,
  fields: readonly FeatureField[],
  slots: readonly Point[]
): SectorFeatures {
  if (!isStarSector(sectorX, sectorY, worldSeed)) return {};
  const rng = new SeededRng(`${worldSeed}:${sectorX}:${sectorY}:features`);
  let roll = rng.next() * STAR_CLASSES.reduce((sum, entry) => sum + entry.weight, 0);
  const starType = required(
    STAR_CLASSES.find((entry) => (roll -= entry.weight) < 0) ?? STAR_CLASSES[0],
    'starType'
  );
  const starRadius = Math.round(rng.nextFloat(...starType.radius));
  const corners = [bounds.minX, bounds.maxX].flatMap((x) =>
    [bounds.minY, bounds.maxY].map((y) => ({ x, y }))
  );
  // The star keeps off fields and slots; if no open spot turns up, it takes the spot that keeps
  // farthest from all of them.
  const starClearance = (point: Point) =>
    Math.min(
      ...fields.map((field) => distance(field.center, point) - field.extent - starRadius),
      ...corners.map(
        (corner) => distance(corner, point) - WORLD_CONFIG.CORNER_FIELD.RADIUS - starRadius
      ),
      ...slots.map(
        (slot) => distance(slot, point) - WORLD_CONFIG.STARTER_POCKET.MAX_DIST - starRadius
      )
    );
  let starAt: Point | undefined;
  let bestClearance = -Infinity;
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const point = {
      x: Math.round(rng.nextFloat(bounds.minX + starRadius, bounds.maxX - starRadius)),
      y: Math.round(rng.nextFloat(bounds.minY + starRadius, bounds.maxY - starRadius)),
    };
    const clearance = starClearance(point);
    if (clearance > bestClearance) {
      bestClearance = clearance;
      starAt = point;
    }
    if (clearance >= BODY_GAP) break;
  }
  const star = { ...required(starAt, 'starAt'), starClass: starType.starClass, radius: starRadius };
  return { star };
}
