import { getSpacecraft, WARP } from '@orions-frontier/game-config';
import { AppError, ErrorCode, type MiningPreview } from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { findMiningRoute, getUserScannerCoverages } from '../station/index.js';
import { calculateMiningCycle } from '../../lib/mining-cycle.js';
import { calcDistance } from '../../lib/travel.js';
import {
  findVisibleAsteroid,
  getUserRevealedAsteroidIds,
  isAsteroidKnown,
  isAsteroidScanned,
  sumAsteroidRemainingAmount,
} from '../map/index.js';
import { getStationResearchModifiers } from '../research/index.js';

export interface MiningPreviewInput {
  userId: string;
  asteroidId: string;
  stationId: string;
  spacecraftKey: string;
  minerCount: number;
  /** Flight times at warp speed; the preview charges nothing. */
  warp?: boolean;
}

/** Mining cycle preview for a station's miners on an asteroid; the reserve stays hidden unless scanned. */
export async function getMiningPreview({
  userId,
  asteroidId,
  stationId,
  spacecraftKey,
  minerCount,
  warp = false,
}: MiningPreviewInput): Promise<MiningPreview> {
  const db = getDb();
  const spacecraft = getSpacecraft(spacecraftKey);
  if (!spacecraft) throw new AppError(ErrorCode.NOT_FOUND, 'Spacecraft not found');
  const modifiers = await getStationResearchModifiers(db, stationId);
  const [row, visibleAsteroid, coverages, revealedIds] = await Promise.all([
    findMiningRoute(db, { stationId, userId, spacecraftKey, asteroidId }),
    // Same rule as the asteroid detail: without visible ore left the asteroid does not exist.
    findVisibleAsteroid(db, asteroidId, modifiers.visibleResources),
    getUserScannerCoverages(userId),
    getUserRevealedAsteroidIds(userId),
  ]);

  const scanned = !!visibleAsteroid && isAsteroidScanned(coverages, revealedIds, visibleAsteroid);
  if (!row || !visibleAsteroid || !isAsteroidKnown(visibleAsteroid.kind, scanned)) {
    throw new AppError(ErrorCode.NOT_FOUND, 'Station, miner or asteroid not found');
  }
  if (spacecraft.speed <= 0 || spacecraft.miningRate <= 0 || spacecraft.cargo <= 0) {
    throw new AppError(ErrorCode.INVALID_INPUT, 'Selected spacecraft cannot perform mining trips');
  }
  if (minerCount > row.available) {
    throw new AppError(ErrorCode.INVALID_INPUT, `Only ${row.available} miners available`);
  }

  const remainingAmount = await sumAsteroidRemainingAmount(
    db,
    asteroidId,
    modifiers.visibleResources
  );
  const distance = calcDistance(
    { x: row.stationX, y: row.stationY },
    { x: row.asteroidX, y: row.asteroidY }
  );
  const effectiveRate = spacecraft.miningRate * modifiers.miningRate;
  const effectiveCargo = spacecraft.cargo * modifiers.cargo;
  const effectiveSpeed = spacecraft.speed * modifiers.speed * (warp ? WARP.SPEED : 1);

  const mined = calculateMiningCycle({
    distance,
    speed: effectiveSpeed,
    miningRate: effectiveRate,
    cargoCapacity: effectiveCargo,
    minerCount,
    remainingAmount,
  });
  // Deep Core Drilling raises what arrives, not what the asteroid loses.
  const cycle = {
    ...mined,
    deliveryPerHourPerMiner: mined.deliveryPerHourPerMiner * modifiers.yield,
    totalDeliveryPerHour: mined.totalDeliveryPerHour * modifiers.yield,
  };

  // Blind mining: timing is known, the reserve is not.
  const preview = scanned
    ? {
        distance,
        speed: effectiveSpeed,
        miningRate: effectiveRate,
        cargoCapacity: effectiveCargo,
        remainingAmount,
        ...cycle,
      }
    : {
        distance,
        speed: effectiveSpeed,
        miningRate: effectiveRate,
        cargoCapacity: effectiveCargo,
        ...cycle,
        remainingAmount: null,
        estimatedDepletionHours: null,
        finalBatchAmount: null,
      };
  return preview;
}
