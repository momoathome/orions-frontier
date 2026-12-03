import {
  entriesOf,
  required,
  type AsteroidSize,
  type ResourceMap,
  type SlotMapResponse,
  type SlotView,
} from '@orions-frontier/shared';
import { getDb, type QueryDb, type Tx } from '../../lib/db/index.js';
import { WORLD_CONFIG } from '../../lib/world-config.js';
import {
  insertAsteroids,
  insertAsteroidVeins,
  listAsteroidPositions,
  listAsteroidPositionsInSector,
} from './repositories/asteroids.js';
import {
  findSectorByCoordinates,
  insertSectorIfAbsent,
  listSectorCoordinates,
} from './repositories/sectors.js';
import {
  insertSpawnSlots,
  listFreeSpawnSlots,
  listSlotsWithStations,
} from './repositories/spawn-slots.js';
import { generateSector, generateStarterPocket } from '../../lib/world-gen/sector-gen.js';
import type { GeneratedAsteroid } from '../../lib/world-gen/types.js';
import {
  createRealtimeExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';

type SectorDb = Pick<ReturnType<typeof getDb>, 'insert' | 'select'>;
const BATCH_SIZE = 500;

/** Debris takes the size of the asteroids that hold about as much. */
export function debrisSize(total: number): AsteroidSize {
  const amounts = WORLD_CONFIG.ASTEROID_RESOURCE_AMOUNT;
  if (total < amounts.medium.min) return 'small';
  if (total < amounts.large.min) return 'medium';
  return total < amounts.massive.min ? 'large' : 'massive';
}

/** Battle remains as a debris asteroid with one vein per resource; salvagers mine it out. */
export async function insertDebrisAsteroid(
  tx: Tx,
  debris: { sectorId: string; x: number; y: number; resources: ResourceMap },
  context: GameExecutionContext
): Promise<string> {
  const veins = entriesOf(debris.resources).filter(([, amount]) => amount > 0);
  const id = context.nextId('asteroid');
  await insertAsteroids(tx, [
    {
      id,
      sectorId: debris.sectorId,
      x: debris.x,
      y: debris.y,
      chunkX: Math.floor(debris.x / WORLD_CONFIG.CHUNK_SIZE),
      chunkY: Math.floor(debris.y / WORLD_CONFIG.CHUNK_SIZE),
      size: debrisSize(veins.reduce((sum, [, amount]) => sum + amount, 0)),
      kind: 'debris',
      createdAt: context.now,
      updatedAt: context.now,
    },
  ]);
  await insertAsteroidVeins(
    tx,
    veins.map(([resourceKey, amount], index) => ({
      id: context.nextId('asteroid-vein'),
      asteroidId: id,
      veinType: index === 0 ? 'primary' : 'secondary',
      resourceKey,
      remainingAmount: amount,
      initialAmount: amount,
      createdAt: context.now,
    }))
  );
  return id;
}

/**
 * Inserts the slot's starter pocket. A reused slot keeps what is left of the previous pocket; only
 * asteroids mined out since then come back, so nothing is stacked twice. Call with the slot locked.
 */
export async function insertStarterPocket(
  tx: Tx,
  slot: { sectorId: string; slotIndex: number; x: number; y: number },
  sectorSeed: string,
  context: GameExecutionContext
): Promise<void> {
  const taken = new Set(
    (await listAsteroidPositionsInSector(tx, slot.sectorId)).map(({ x, y }) => `${x}:${y}`)
  );
  const pocket = generateStarterPocket(slot, sectorSeed).filter(
    ({ x, y }) => !taken.has(`${x}:${y}`)
  );
  await insertGeneratedAsteroids(tx, slot.sectorId, pocket, context);
}

export async function insertGeneratedAsteroids(
  db: Pick<SectorDb, 'insert'>,
  sectorId: string,
  generated: GeneratedAsteroid[],
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<void> {
  for (let offset = 0; offset < generated.length; offset += BATCH_SIZE) {
    const batch = generated.slice(offset, offset + BATCH_SIZE);
    const asteroidRows = batch.map((asteroid) => ({
      id: context.nextId('asteroid'),
      x: asteroid.x,
      y: asteroid.y,
      chunkX: asteroid.chunkX,
      chunkY: asteroid.chunkY,
      size: asteroid.size,
      kind: asteroid.kind,
      sectorId,
      createdAt: context.now,
      updatedAt: context.now,
    }));
    await insertAsteroids(db, asteroidRows);

    const veins = asteroidRows.flatMap((asteroid, index) =>
      required(batch[index], 'batch[index]').veins.map((vein) => ({
        id: context.nextId('asteroid-vein'),
        asteroidId: asteroid.id,
        veinType: vein.veinType,
        resourceKey: vein.resourceKey,
        remainingAmount: vein.remainingAmount,
        initialAmount: vein.remainingAmount,
        createdAt: context.now,
      }))
    );
    if (veins.length > 0) await insertAsteroidVeins(db, veins);
  }
}

export async function ensureSector(
  db: SectorDb,
  sectorX: number,
  sectorY: number,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<string> {
  const generated = generateSector(sectorX, sectorY, context.worldSeed);
  const created = await insertSectorIfAbsent(db, {
    id: context.nextId('sector'),
    sectorX,
    sectorY,
    seed: generated.seed,
    features: generated.features,
    createdAt: context.now,
  });

  if (!created) {
    const existing = await findSectorByCoordinates(db, sectorX, sectorY);
    if (!existing) throw new Error('Sector creation raced without a persisted winner');
    return existing.id;
  }

  await insertGeneratedAsteroids(db, created.id, generated.asteroids, context);
  await insertSpawnSlots(
    db,
    generated.spawnSlots.map((slot) => ({
      id: context.nextId('spawn-slot'),
      sectorId: created.id,
      slotIndex: slot.slotIndex,
      x: slot.x,
      y: slot.y,
      createdAt: context.now,
    }))
  );
  return created.id;
}

/** Opens the unknown sector next to a known one that lies nearest the world center. */
export async function openSectorNearCenter(
  tx: Tx,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<string> {
  const existing = await listSectorCoordinates(tx);
  const known = new Set(existing.map(({ sectorX, sectorY }) => `${sectorX},${sectorY}`));
  const candidates = existing
    .flatMap(({ sectorX, sectorY }) => [
      { sectorX: sectorX + 1, sectorY },
      { sectorX: sectorX - 1, sectorY },
      { sectorX, sectorY: sectorY + 1 },
      { sectorX, sectorY: sectorY - 1 },
    ])
    .filter(({ sectorX, sectorY }) => !known.has(`${sectorX},${sectorY}`))
    .sort(
      (left, right) =>
        Math.max(Math.abs(left.sectorX), Math.abs(left.sectorY)) -
          Math.max(Math.abs(right.sectorX), Math.abs(right.sectorY)) ||
        Math.abs(left.sectorX) +
          Math.abs(left.sectorY) -
          (Math.abs(right.sectorX) + Math.abs(right.sectorY)) ||
        left.sectorY - right.sectorY ||
        left.sectorX - right.sectorX
    );
  const next = candidates[0] ?? { sectorX: 0, sectorY: 0 };
  return ensureSector(tx, next.sectorX, next.sectorY, context);
}

/** Every slot with its public state; reserved slots name no mission or owner. */
export async function listSlotViews(db: QueryDb): Promise<SlotView[]> {
  const rows = await listSlotsWithStations(db);
  return rows.map((slot) => ({
    id: slot.id,
    sectorX: slot.sectorX,
    sectorY: slot.sectorY,
    x: slot.x,
    y: slot.y,
    state: slot.stationName !== null ? 'occupied' : slot.reserved ? 'reserved' : 'free',
    station:
      slot.stationName === null
        ? null
        : { name: slot.stationName, ownerType: slot.ownerRole === 'bot' ? 'bot' : 'player' },
  }));
}

/**
 * The start view: sectors, slots and asteroid positions anyone can see. With no free slot left it
 * first opens a sector, so a new player always has a choice.
 */
export async function getSlotMap(
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<SlotMapResponse> {
  const db = getDb();
  if ((await listFreeSpawnSlots(db).limit(1)).length === 0) {
    await db.transaction((tx) => openSectorNearCenter(tx, context));
  }
  // known-limit: sends every asteroid position of the world; page by viewport once worlds grow.
  const [sectorRows, slotRows, asteroidRows, [preselected]] = await Promise.all([
    listSectorCoordinates(db),
    listSlotViews(db),
    listAsteroidPositions(db),
    listFreeSpawnSlots(db).limit(1),
  ]);
  return {
    sectorSize: { width: WORLD_CONFIG.SECTOR.WIDTH, height: WORLD_CONFIG.SECTOR.HEIGHT },
    sectors: sectorRows,
    slots: slotRows,
    asteroids: asteroidRows,
    preselectedSlotId: preselected?.slot.id ?? null,
  };
}
