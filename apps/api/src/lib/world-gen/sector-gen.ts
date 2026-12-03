import type { ResourceKey } from '@orions-frontier/shared';
import { WORLD_CONFIG } from '../world-config.js';
import { buildAsteroid, buildStarterAsteroid, pickWeighted } from './asteroid-gen.js';
import type { SizeWeights } from './asteroid-gen.js';
import { SeededRng } from './rng.js';
import { generateSectorFeatures } from './sector-features.js';
import { sampleBelt, sampleCloud } from './shapes.js';
import type { GeneratedAsteroid, GeneratedSector, GeneratedSpawnSlot } from './types.js';
import { buildFreighter, buildLandmark, rollLandmark } from './wreck-gen.js';

interface Point {
  x: number;
  y: number;
}

/** An area no generated asteroid enters: the star's body or a landmark's cleared surroundings. */
interface KeepOut extends Point {
  radius: number;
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
  fields: readonly FieldPlan[],
  keepOut: readonly KeepOut[] = []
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
    // The starter pocket stays outside a landmark's cleared area.
    keepOut.every(
      (area) => Math.hypot(point.x - area.x, point.y - area.y) >= area.radius + SAFE_SPAWN_RADIUS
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

const isOutsideKeepOut = (point: Point, keepOut: readonly KeepOut[]): boolean =>
  keepOut.every((area) => Math.hypot(area.x - point.x, area.y - point.y) >= area.radius);

function addAsteroid(
  point: Point,
  primaryResource: ResourceKey,
  pool: readonly { resource: ResourceKey; weight: number }[],
  sizeWeights: SizeWeights,
  rng: SeededRng,
  bounds: ReturnType<typeof sectorBounds>,
  slots: GeneratedSpawnSlot[],
  keepOut: readonly KeepOut[],
  grid: SpatialGrid,
  result: GeneratedAsteroid[]
): boolean {
  if (
    !isInsideSector(point, bounds) ||
    !isOutsideSpawnZones(point, slots) ||
    !isOutsideKeepOut(point, keepOut) ||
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

/**
 * A landmark keeps its whole cleared area inside the sector and off the rare corner clouds; if no
 * random spot fits, the sector center always does.
 */
function placeLandmark(
  kind: 'ruin' | 'megastructure',
  bounds: ReturnType<typeof sectorBounds>,
  rng: SeededRng
): KeepOut {
  const { WRECKS, CORNER_FIELD } = WORLD_CONFIG;
  const radius = kind === 'ruin' ? WRECKS.RUIN.CLEAR_RADIUS : WRECKS.MEGASTRUCTURE.CLEAR_RADIUS;
  const corners = [bounds.minX, bounds.maxX].flatMap((x) =>
    [bounds.minY, bounds.maxY].map((y) => ({ x, y }))
  );
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const point = {
      x: Math.round(rng.nextFloat(bounds.minX + radius, bounds.maxX - radius)),
      y: Math.round(rng.nextFloat(bounds.minY + radius, bounds.maxY - radius)),
    };
    if (
      corners.every(
        (corner) =>
          Math.hypot(corner.x - point.x, corner.y - point.y) >= radius + CORNER_FIELD.RADIUS
      )
    ) {
      return { ...point, radius };
    }
  }
  return { x: bounds.centerX, y: bounds.centerY, radius };
}

export function generateSector(
  sectorX: number,
  sectorY: number,
  worldSeed: string
): GeneratedSector {
  const seed = `${worldSeed}:${sectorX}:${sectorY}`;
  const { ASTEROIDS_PER_FIELD, BACKGROUND_BY_FIELD_COUNT } = WORLD_CONFIG.DISTRIBUTION;
  const { WRECKS } = WORLD_CONFIG;
  const layoutRng = new SeededRng(`${seed}:layout`);
  const layoutFieldCount = layoutRng.pick([3, 4, 5] as const);
  // Wrecks draw from their own strands, so sectors without a landmark stay as they were.
  const startingWorld =
    Math.max(Math.abs(sectorX), Math.abs(sectorY)) <= WORLD_CONFIG.INITIAL_SECTOR_RADIUS;
  const landmarkRng = new SeededRng(`${seed}:landmark`);
  const landmark = rollLandmark(landmarkRng, startingWorld);
  const fieldCount =
    landmark === 'megastructure' ? landmarkRng.pick(WRECKS.MEGASTRUCTURE.FIELDS) : layoutFieldCount;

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
  // The landmark goes before the slots so their starter pockets stay out of its cleared area.
  const clearing = landmark ? placeLandmark(landmark, bounds, landmarkRng) : null;
  const spawnSlots = generateSpawnSlots(sectorX, sectorY, seed, fields, clearing ? [clearing] : []);
  // The star comes before the asteroids so they keep off it; its own seed strand leaves them as is.
  const features = generateSectorFeatures(
    sectorX,
    sectorY,
    worldSeed,
    bounds,
    [...fields, ...(clearing ? [{ center: clearing, extent: clearing.radius }] : [])],
    spawnSlots
  );
  const keepOut: KeepOut[] = [
    ...(clearing ? [clearing] : []),
    ...(features.star
      ? [{ ...features.star, radius: features.star.radius + WORLD_CONFIG.ASTEROID_MIN_DISTANCE }]
      : []),
  ];
  const grid = new SpatialGrid(WORLD_CONFIG.ASTEROID_MIN_DISTANCE);
  const asteroids: GeneratedAsteroid[] = [];
  if (landmark && clearing) {
    const wreck = buildLandmark(landmark, clearing.x, clearing.y, landmarkRng);
    grid.add(wreck);
    asteroids.push(wreck);
  }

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
        !isOutsideKeepOut(rock, keepOut)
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
          keepOut,
          grid,
          asteroids
        )
      ) {
        placed += 1;
      }
    }
  });

  const backgroundRng = new SeededRng(`${seed}:background`);
  const backgroundCount =
    landmark === 'megastructure'
      ? WRECKS.MEGASTRUCTURE.BACKGROUND
      : BACKGROUND_BY_FIELD_COUNT[layoutFieldCount];
  for (let index = 0; index < backgroundCount; index += 1) {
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
        keepOut,
        grid,
        asteroids
      );
      if (asteroids.length > before) break;
    }
  }

  const wreckRng = new SeededRng(`${seed}:wrecks`);
  const freighters = wreckRng.nextInt(WRECKS.FREIGHTERS.MIN, WRECKS.FREIGHTERS.MAX);
  for (let index = 0; index < freighters; index += 1) {
    for (let attempt = 0; attempt < 32; attempt += 1) {
      const point = {
        x: Math.round(wreckRng.nextFloat(bounds.minX, bounds.maxX)),
        y: Math.round(wreckRng.nextFloat(bounds.minY, bounds.maxY)),
      };
      if (
        !isInsideSector(point, bounds) ||
        !isOutsideSpawnZones(point, spawnSlots) ||
        !isOutsideKeepOut(point, keepOut) ||
        !grid.isClear(point)
      ) {
        continue;
      }
      grid.add(point);
      asteroids.push(buildFreighter(point.x, point.y, wreckRng, startingWorld));
      break;
    }
  }

  // Last and from its own strand, so everything else in the sector stays as it was.
  const kyberRng = new SeededRng(`${seed}:slot-kyber`);
  const { SLOT_KYBER_RADIUS, SLOT_KYBER_SIZE_WEIGHTS, FIELD_BASE_RESOURCES } = WORLD_CONFIG;
  const minimumShare = (WORLD_CONFIG.SECTOR.SAFE_SPAWN_RADIUS / SLOT_KYBER_RADIUS) ** 2;
  // Corner clouds hold only their own rare resource.
  const kyberKeepOut: KeepOut[] = [
    ...keepOut,
    ...[bounds.minX, bounds.maxX].flatMap((x) =>
      [bounds.minY, bounds.maxY].map((y) => ({ x, y, radius: WORLD_CONFIG.CORNER_FIELD.RADIUS }))
    ),
  ];
  for (const slot of spawnSlots) {
    const hasKyber = asteroids.some(
      (rock) =>
        rock.kind === 'asteroid' &&
        rock.veins.some((vein) => vein.resourceKey === 'kyber_crystal') &&
        Math.hypot(rock.x - slot.x, rock.y - slot.y) <= SLOT_KYBER_RADIUS
    );
    for (let attempt = 0, placed = hasKyber; attempt < 64 && !placed; attempt += 1) {
      const angle = kyberRng.next() * Math.PI * 2;
      const distance = SLOT_KYBER_RADIUS * Math.sqrt(kyberRng.nextFloat(minimumShare, 1));
      placed = addAsteroid(
        { x: slot.x + Math.cos(angle) * distance, y: slot.y + Math.sin(angle) * distance },
        'kyber_crystal',
        FIELD_BASE_RESOURCES,
        SLOT_KYBER_SIZE_WEIGHTS,
        kyberRng,
        bounds,
        spawnSlots,
        kyberKeepOut,
        grid,
        asteroids
      );
    }
  }

  return { sectorX, sectorY, seed, fieldCount, asteroids, spawnSlots, features };
}
