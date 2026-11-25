import { required } from '@orions-frontier/shared';
import type { getDb, Tx } from '../../lib/db/index.js';
import { insertAsteroids, insertAsteroidVeins } from './repositories/asteroids.js';
import {
  findSectorByCoordinates,
  insertSectorIfAbsent,
  listSectorCoordinates,
} from './repositories/sectors.js';
import { insertSpawnSlots } from './repositories/spawn-slots.js';
import { generateSector } from '../../lib/world-gen/sector-gen.js';
import type { GeneratedAsteroid } from '../../lib/world-gen/types.js';
import {
  createRealtimeExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';

type SectorDb = Pick<ReturnType<typeof getDb>, 'insert' | 'select'>;
const BATCH_SIZE = 500;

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
