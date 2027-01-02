import { getDb, type Tx } from '../../lib/db/index.js';
import {
  findOwnedStation,
  insertStation,
  listActiveStationsByUser,
  findOwnedStationInSector,
  listStationDestroyedAtByUser,
  lockStationCreation,
  type StationRow,
} from './repositories/stations.js';
import { announceUnlocks, recordProgress } from '../achievements/index.js';
import { touchAllianceCoverage } from '../alliance/index.js';
import { updateUser } from '../auth/index.js';
import { recordLogbookEvents } from '../logbook/index.js';
import { seedStationResources } from './resources.js';
import { seedStationBuildings } from './buildings.js';
import { seedStationDefenseUpgrades } from './defense.js';
import { seedStationSpacecrafts } from './spacecraft.js';
import type { ResourceMap, Station } from '@orions-frontier/shared';
import { AppError, ErrorCode } from '@orions-frontier/shared';
import {
  insertStarterPocket,
  openSectorNearCenter,
  assignSpawnSlot,
  findFreeSpawnSlotForUpdate,
} from '../map/index.js';
import { getUserScannerCoverages } from './scanner-coverage.js';
import { WORLD_CONFIG } from '../../lib/world-config.js';
import {
  ATTACK_PROTECTION_DURATION_MS,
  calculateScannerRange,
  currentIntegrity,
} from '@orions-frontier/game-config';
import { getResearchModifiers } from '../research/index.js';
import { getStationVisualProfiles, starterStationVisualProfile } from './visual.js';
import {
  createRealtimeExecutionContext,
  gameNow,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';

const toStation = (
  row: StationRow,
  scannerRange: number,
  maxIntegrity: number,
  visualProfile = starterStationVisualProfile()
): Station => ({
  id: row.id,
  userId: row.userId,
  sectorId: row.sectorId,
  name: row.name,
  x: row.x,
  y: row.y,
  scannerRange,
  visualProfile,
  integrity: currentIntegrity(row.integrity, row.integrityUpdatedAt, gameNow(), maxIntegrity),
  maxIntegrity,
  createdAt: row.createdAt.toISOString(),
});

/** Returns the station id when it belongs to the user, otherwise throws NOT_FOUND. */
export const ownStation = async (userId: string, stationId: string): Promise<string> => {
  const station = await findOwnedStation(getDb(), stationId, userId);
  if (!station) throw new AppError(ErrorCode.NOT_FOUND, 'Station not found');
  return station.id;
};

export const getUserStations = async (userId: string): Promise<Station[]> => {
  const db = getDb();
  const [rows, coverages, { maxIntegrity }] = await Promise.all([
    listActiveStationsByUser(db, userId),
    getUserScannerCoverages(userId),
    getResearchModifiers(userId, db),
  ]);
  const ranges = new Map(coverages.map((coverage) => [coverage.stationId, coverage.range]));
  const visualProfiles = await getStationVisualProfiles(rows.map((row) => row.id));
  return rows.map((row) =>
    toStation(row, ranges.get(row.id) ?? 0, maxIntegrity, visualProfiles.get(row.id))
  );
};

/** Inserts a station with its starting resources, buildings and defenses; no ships. */
export async function insertSeededStation(
  tx: Tx,
  values: { userId: string; name: string; sectorId: string; x: number; y: number },
  context: GameExecutionContext,
  resources?: ResourceMap,
  buildingLevel = 1
): Promise<StationRow> {
  const station = await insertStation(tx, {
    id: context.nextId('station'),
    ...values,
    chunkX: Math.floor(values.x / WORLD_CONFIG.CHUNK_SIZE),
    chunkY: Math.floor(values.y / WORLD_CONFIG.CHUNK_SIZE),
    createdAt: context.now,
  });
  if (!station) throw new Error('Failed to create station');
  await seedStationResources(station.id, tx, resources);
  await seedStationBuildings(station.id, tx, context, buildingLevel);
  await seedStationDefenseUpgrades(station.id, tx, context);
  await touchAllianceCoverage(tx, values.userId);
  return station;
}

/**
 * A player founds the first station on a free slot (the chosen one, else the preselection). A bot
 * gets one once in its life, on the chosen slot if its sector keeps `keepFree` others free; with a
 * `sectorId` one per sector, for the dev tools.
 */
export const createStation = async (
  userId: string,
  data: {
    name: string;
    kind?: 'player' | 'bot';
    slotId?: string;
    sectorId?: string;
    keepFree?: number;
  },
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<Station> => {
  const db = getDb();
  const kind = data.kind ?? 'player';

  const { station, unlocked } = await db.transaction(async (tx) => {
    // A new station starts with a level 1 scanner; Sensor Arrays is account-wide.
    const created = async (row: StationRow) => {
      const modifiers = await getResearchModifiers(userId, tx);
      return toStation(
        row,
        calculateScannerRange(1) * modifiers.scannerRange,
        modifiers.maxIntegrity
      );
    };
    await lockStationCreation(tx);
    const owned = await listStationDestroyedAtByUser(tx, userId);
    const restart = kind === 'player' && owned.length > 0;
    if (kind === 'bot' && data.sectorId) {
      const existing = await findOwnedStationInSector(tx, userId, data.sectorId);
      if (existing) return { station: await created(existing), unlocked: [] };
    } else if (kind === 'bot' ? owned.length > 0 : owned.some((station) => !station.destroyedAt)) {
      throw new AppError(ErrorCode.ALREADY_EXISTS, 'User already has an initial station');
    }

    const filter = { slotId: data.slotId, sectorId: data.sectorId, keepFree: data.keepFree };
    let slot = await findFreeSpawnSlotForUpdate(tx, filter);
    if (!slot && data.slotId) {
      throw new AppError(ErrorCode.ALREADY_EXISTS, 'This slot was just taken.', {
        reason: 'slot_taken',
      });
    }
    if (!slot && kind === 'player' && !data.sectorId) {
      await openSectorNearCenter(tx, context);
      slot = await findFreeSpawnSlotForUpdate(tx, filter);
    }
    if (!slot) throw new AppError(ErrorCode.VALIDATION_ERROR, 'No free station slot is available.');

    const row = await insertSeededStation(
      tx,
      { userId, name: data.name, sectorId: slot.slot.sectorId, x: slot.slot.x, y: slot.slot.y },
      context
    );
    // A restart after losing every station renews the attack protection. After the station, so
    // the user row is locked after the alliance row, in the order removeAllianceMember locks them.
    if (restart) {
      await updateUser(tx, userId, {
        protectedUntil: new Date(context.now.getTime() + ATTACK_PROTECTION_DURATION_MS),
        attackProtectionBrokenAt: null,
      });
    }
    await assignSpawnSlot(tx, slot.slot.id, row.id);
    await seedStationSpacecrafts(row.id, tx, context);
    await insertStarterPocket(tx, slot.slot, slot.sectorSeed, context);

    const progress = restart ? [{ userId, key: 'restarts' as const, amount: 1 }] : [];
    return {
      station: await created(row),
      unlocked: await recordProgress(tx, context.now, [], progress),
    };
  });
  await recordLogbookEvents(unlocked);
  announceUnlocks(unlocked);
  return station;
};
