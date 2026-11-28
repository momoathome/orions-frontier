import type { ResourceKey, SectorFeatures } from '@orions-frontier/shared';
import { WORLD_CONFIG } from '../world-config.js';
import { buildAsteroid, buildStarterAsteroid, pickWeighted } from './asteroid-gen.js';
import type { SizeWeights } from './asteroid-gen.js';
import { SeededRng } from './rng.js';
import { generateSectorFeatures } from './sector-features.js';
import { sampleBelt, sampleCloud } from './shapes.js';
import type { GeneratedAsteroid, GeneratedSector, GeneratedSpawnSlot } from './types.js';

interface Point {
  x: number;
  y: number;
}

class SpatialGrid {
  private readonly cells = new Map<string, Point[]>();

  constructor(private readonly cellSize: number) {}

  private cell(value: number): number {
    return Math.floor(value / this.cellSize);
  }

  private key(x: number, y: number): string {
    return `${x},${y}`;
  }

  add(point: Point): void {
    const key = this.key(this.cell(point.x), this.cell(point.y));
    const points = this.cells.get(key);
    if (points) points.push(point);
    else this.cells.set(key, [point]);
  }

  isClear(point: Point): boolean {
    const cellX = this.cell(point.x);
    const cellY = this.cell(point.y);
    const minimumDistanceSquared = this.cellSize ** 2;
    for (let x = cellX - 1; x <= cellX + 1; x += 1) {
      for (let y = cellY - 1; y <= cellY + 1; y += 1) {
        for (const existing of this.cells.get(this.key(x, y)) ?? []) {
          if ((existing.x - point.x) ** 2 + (existing.y - point.y) ** 2 < minimumDistanceSquared) {
            return false;
          }
        }
      }
    }
    return true;
  }
}

const sectorBounds = (sectorX: number, sectorY: number) => {
  const { WIDTH, HEIGHT } = WORLD_CONFIG.SECTOR;
  const centerX = sectorX * WIDTH;
  const centerY = sectorY * HEIGHT;
  return {
    centerX,
    centerY,
    minX: centerX - WIDTH / 2,
    maxX: centerX + WIDTH / 2,
    minY: centerY - HEIGHT / 2,
    maxY: centerY + HEIGHT / 2,
  };
};

interface FieldPlan {
  center: Point;
  /** Distance from the center that the field's asteroids reach at most. */
  extent: number;
  shape: { kind: 'cloud'; radius: number } | { kind: 'belt'; length: number; width: number };
}

const SPAWN_SLOT_ATTEMPTS = 64;
/** Candidate points per field, so asteroids that hit a slot or a neighbor are replaced. */
const FIELD_CANDIDATES = WORLD_CONFIG.DISTRIBUTION.ASTEROIDS_PER_FIELD * 4;

/**
 * Slots go first, next to a field, so field and background asteroids keep clear of every starter
 * pocket. A slot that finds no spot near a field falls back to any clear spot in the sector.
 */
export function generateSpawnSlots(
  sectorX: number,
  sectorY: number,
  sectorSeed: string,
  fields: readonly FieldPlan[]
): GeneratedSpawnSlot[] {
  const { SLOTS, SAFE_SPAWN_RADIUS } = WORLD_CONFIG.SECTOR;
  const bounds = sectorBounds(sectorX, sectorY);
  const rng = new SeededRng(`${sectorSeed}:slots`);
  const count = rng.nextInt(SLOTS.MIN, SLOTS.MAX);
  const slots: GeneratedSpawnSlot[] = [];
  const fits = (point: Point) =>
    point.x >= bounds.minX + SAFE_SPAWN_RADIUS &&
    point.x <= bounds.maxX - SAFE_SPAWN_RADIUS &&
    point.y >= bounds.minY + SAFE_SPAWN_RADIUS &&
    point.y <= bounds.maxY - SAFE_SPAWN_RADIUS &&
    slots.every(
      (slot) => (slot.x - point.x) ** 2 + (slot.y - point.y) ** 2 >= (SAFE_SPAWN_RADIUS * 2) ** 2
    ) &&
    // Corner fields stay whole: no starter zone reaches into them.
    [bounds.minX, bounds.maxX].every((cornerX) =>
      [bounds.minY, bounds.maxY].every(
        (cornerY) =>
          Math.hypot(point.x - cornerX, point.y - cornerY) >=
          WORLD_CONFIG.CORNER_FIELD.RADIUS + SAFE_SPAWN_RADIUS
      )
    );

  for (let index = 0; index < count; index += 1) {
    let placed: Point | undefined;
    for (let attempt = 0; attempt < SPAWN_SLOT_ATTEMPTS * 2 && !placed; attempt += 1) {
      const field = fields[(index + attempt) % fields.length];
      const point =
        field && attempt < SPAWN_SLOT_ATTEMPTS
          ? (() => {
              const angle = rng.next() * Math.PI * 2;
              const distance = field.extent + rng.nextFloat(100, 400);
              return {
                x: Math.round(field.center.x + Math.cos(angle) * distance),
                y: Math.round(field.center.y + Math.sin(angle) * distance),
              };
            })()
          : {
              x: Math.round(rng.nextFloat(bounds.minX, bounds.maxX)),
              y: Math.round(rng.nextFloat(bounds.minY, bounds.maxY)),
            };
      if (fits(point)) placed = point;
    }
    if (placed) slots.push({ slotIndex: slots.length, ...placed });
  }
  return slots;
}

function isInsideSector(point: Point, bounds: ReturnType<typeof sectorBounds>): boolean {
  return (
    point.x >= bounds.minX &&
    point.x < bounds.maxX &&
    point.y >= bounds.minY &&
    point.y < bounds.maxY
  );
}

function isOutsideSpawnZones(point: Point, slots: readonly Point[]): boolean {
  const minimumDistanceSquared = WORLD_CONFIG.SECTOR.SAFE_SPAWN_RADIUS ** 2;
  return slots.every(
    (slot) => (slot.x - point.x) ** 2 + (slot.y - point.y) ** 2 >= minimumDistanceSquared
  );
}

/** No asteroid lies on the star's body. */
function isOutsideStar(point: Point, star: SectorFeatures['star']): boolean {
  return (
    !star ||
    Math.hypot(star.x - point.x, star.y - point.y) >=
      star.radius + WORLD_CONFIG.ASTEROID_MIN_DISTANCE
  );
}

function addAsteroid(
  point: Point,
  primaryResource: ResourceKey,
  pool: readonly { resource: ResourceKey; weight: number }[],
  sizeWeights: SizeWeights,
  rng: SeededRng,
  bounds: ReturnType<typeof sectorBounds>,
  slots: GeneratedSpawnSlot[],
  star: SectorFeatures['star'],
  grid: SpatialGrid,
  result: GeneratedAsteroid[]
): boolean {
  if (
    !isInsideSector(point, bounds) ||
    !isOutsideSpawnZones(point, slots) ||
    !isOutsideStar(point, star) ||
    !grid.isClear(point)
  ) {
    return false;
  }
  grid.add(point);
  result.push(buildAsteroid(point.x, point.y, primaryResource, pool, rng, sizeWeights));
  return true;
}

export function generateStarterPocket(
  slot: Pick<GeneratedSpawnSlot, 'slotIndex' | 'x' | 'y'>,
  sectorSeed: string
): GeneratedAsteroid[] {
  const rng = new SeededRng(`${sectorSeed}:starter:${slot.slotIndex}`);
  const grid = new SpatialGrid(WORLD_CONFIG.ASTEROID_MIN_DISTANCE);
  const result: GeneratedAsteroid[] = [];

  for (const guaranteed of WORLD_CONFIG.STARTER_POCKET.GUARANTEED) {
    for (let attempt = 0; attempt < 64; attempt += 1) {
      const distance = rng.nextFloat(
        WORLD_CONFIG.STARTER_POCKET.MIN_DIST,
        WORLD_CONFIG.STARTER_POCKET.MAX_DIST
      );
      const angle = rng.next() * Math.PI * 2;
      const point = {
        x: slot.x + Math.cos(angle) * distance,
        y: slot.y + Math.sin(angle) * distance,
      };
      if (!grid.isClear(point)) continue;
      grid.add(point);
      result.push(buildStarterAsteroid(point.x, point.y, guaranteed, rng));
      break;
    }
  }
  return result;
}

/**
 * Corner (cornerX, cornerY) is the top-left corner of sector (cornerX, cornerY). The checkerboard
 * gives every sector two Kyber and two Astatine corners.
 */
export const rareResourceForCorner = (cornerX: number, cornerY: number): ResourceKey =>
  Math.abs(cornerX + cornerY) % 2 === 0 ? 'kyber_crystal' : 'astatine';

/**
 * The whole rare cloud at a corner, from the corner's own seed, so all four sectors cut their share
 * from the same field no matter which of them is generated first.
 */
export function generateCornerField(
  cornerX: number,
  cornerY: number,
  worldSeed: string
): GeneratedAsteroid[] {
  const { WIDTH, HEIGHT } = WORLD_CONFIG.SECTOR;
  const { RADIUS, ASTEROIDS } = WORLD_CONFIG.CORNER_FIELD;
  const rareResource = rareResourceForCorner(cornerX, cornerY);
  const pool = [...WORLD_CONFIG.FIELD_BASE_RESOURCES, { resource: rareResource, weight: 40 }];
  const rng = new SeededRng(`${worldSeed}:corner:${cornerX}:${cornerY}`);
  const grid = new SpatialGrid(WORLD_CONFIG.ASTEROID_MIN_DISTANCE);
  const result: GeneratedAsteroid[] = [];
  const center = { x: (cornerX - 0.5) * WIDTH, y: (cornerY - 0.5) * HEIGHT };
  // Each quarter of the circle lies in one sector; quarters differ by at most one rock, and a
  // random quarter starts the round so the extra rocks do not always land in the same sector.
  const count = rng.nextInt(ASTEROIDS.MIN, ASTEROIDS.MAX);
  const firstQuarter = rng.nextInt(0, 3);
  for (let quarter = 0; quarter < 4; quarter += 1) {
    const share = Math.floor(count / 4) + Number((quarter - firstQuarter + 4) % 4 < count % 4);
    let placed = 0;
    for (let attempt = 0; attempt < 32 && placed < share; attempt += 1) {
      const angle = (quarter + rng.next()) * (Math.PI / 2);
      const distance = RADIUS * Math.sqrt(rng.nextFloat(0.05, 1));
      const point = {
        x: center.x + Math.cos(angle) * distance,
        y: center.y + Math.sin(angle) * distance,
      };
      if (!grid.isClear(point)) continue;
      grid.add(point);
      result.push(
        buildAsteroid(
          point.x,
          point.y,
          rareResource,
          pool,
          rng,
          WORLD_CONFIG.RARE_FIELD_SIZE_WEIGHTS
        )
      );
      placed += 1;
    }
  }
  return result;
}

export function generateSector(
  sectorX: number,
  sectorY: number,
  worldSeed: string
): GeneratedSector {
  const seed = `${worldSeed}:${sectorX}:${sectorY}`;
  const { ASTEROIDS_PER_FIELD, BACKGROUND_BY_FIELD_COUNT } = WORLD_CONFIG.DISTRIBUTION;
  const layoutRng = new SeededRng(`${seed}:layout`);
  const fieldCount = layoutRng.pick([3, 4, 5] as const);

  const rng = new SeededRng(seed);
  const bounds = sectorBounds(sectorX, sectorY);
  const fields: FieldPlan[] = Array.from({ length: fieldCount }, (_, field) => {
    const center = {
      x: rng.nextFloat(bounds.minX + 1_250, bounds.maxX - 1_250),
      y: rng.nextFloat(bounds.minY + 1_250, bounds.maxY - 1_250),
    };
    if (field % 2 === 0) {
      const radius = rng.nextFloat(600, 1_100);
      return { center, extent: radius, shape: { kind: 'cloud', radius } };
    }
    const length = rng.nextFloat(1_250, 2_250);
    const width = rng.nextFloat(250, 500);
    return { center, extent: length / 2, shape: { kind: 'belt', length, width } };
  });
  const spawnSlots = generateSpawnSlots(sectorX, sectorY, seed, fields);
  // The star comes before the asteroids so they keep off it; its own seed strand leaves them as is.
  const features = generateSectorFeatures(
    sectorX,
    sectorY,
    worldSeed,
    bounds,
    fields.map(({ center, extent, shape }) => ({ center, extent, kind: shape.kind })),
    spawnSlots
  );
  const grid = new SpatialGrid(WORLD_CONFIG.ASTEROID_MIN_DISTANCE);
  const asteroids: GeneratedAsteroid[] = [];

  // Corner quarters go first so fields and background keep clear of them.
  for (const [cornerX, cornerY] of [
    [sectorX, sectorY],
    [sectorX + 1, sectorY],
    [sectorX, sectorY + 1],
    [sectorX + 1, sectorY + 1],
  ] as const) {
    for (const rock of generateCornerField(cornerX, cornerY, worldSeed)) {
      if (
        !isInsideSector(rock, bounds) ||
        !isOutsideSpawnZones(rock, spawnSlots) ||
        !isOutsideStar(rock, features.star)
      ) {
        continue;
      }
      grid.add(rock);
      asteroids.push(rock);
    }
  }

  fields.forEach(({ center, shape }) => {
    const points =
      shape.kind === 'cloud'
        ? sampleCloud(center.x, center.y, shape.radius, FIELD_CANDIDATES, rng)
        : sampleBelt(center.x, center.y, shape.length, shape.width, FIELD_CANDIDATES, rng);
    const primaryResource = pickWeighted(WORLD_CONFIG.FIELD_BASE_RESOURCES, rng);
    let placed = 0;
    for (const point of points) {
      if (placed === ASTEROIDS_PER_FIELD) break;
      if (
        addAsteroid(
          point,
          primaryResource,
          WORLD_CONFIG.FIELD_BASE_RESOURCES,
          WORLD_CONFIG.FIELD_SIZE_WEIGHTS,
          rng,
          bounds,
          spawnSlots,
          features.star,
          grid,
          asteroids
        )
      ) {
        placed += 1;
      }
    }
  });

  const backgroundRng = new SeededRng(`${seed}:background`);
  for (let index = 0; index < BACKGROUND_BY_FIELD_COUNT[fieldCount]; index += 1) {
    for (let attempt = 0; attempt < 32; attempt += 1) {
      const point = {
        x: backgroundRng.nextFloat(bounds.minX, bounds.maxX),
        y: backgroundRng.nextFloat(bounds.minY, bounds.maxY),
      };
      const before = asteroids.length;
      addAsteroid(
        point,
        pickWeighted(WORLD_CONFIG.BACKGROUND_RESOURCES, backgroundRng),
        WORLD_CONFIG.BACKGROUND_RESOURCES,
        WORLD_CONFIG.BACKGROUND_SIZE_WEIGHTS,
        backgroundRng,
        bounds,
        spawnSlots,
        features.star,
        grid,
        asteroids
      );
      if (asteroids.length > before) break;
    }
  }

  return { sectorX, sectorY, seed, fieldCount, asteroids, spawnSlots, features };
}
