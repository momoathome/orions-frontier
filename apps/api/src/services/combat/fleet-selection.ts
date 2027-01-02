import { AppError, ErrorCode } from '@orions-frontier/shared';
import { getSpacecraft } from '@orions-frontier/game-config';
import type { Tx } from '../../lib/db/index.js';
import {
  assertRoomInFlight,
  listStationSpacecraftIdsByKeys,
  reserveSpacecraft,
} from '../station/index.js';

/** Bombers in a fleet given per spacecraft key. */
export const countBombers = (fleet: Record<string, number>): number =>
  Object.entries(fleet).reduce(
    (sum, [key, amount]) => (getSpacecraft(key)?.role === 'bomber' ? sum + amount : sum),
    0
  );

/** Validates the requested ships: groups in key order, the slowest key and the total amount. */
export function parseAttackFleet(fleet: Record<string, number>) {
  const groups = Object.entries(fleet)
    .filter(([, amount]) => amount !== 0)
    .sort(([a], [b]) => a.localeCompare(b));
  if (groups.length === 0 || groups.some(([, amount]) => !Number.isInteger(amount) || amount < 1)) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'Amount must be a positive integer');
  }
  const spacecraftByKey = new Map(groups.map(([key]) => [key, getSpacecraft(key)]));
  for (const spacecraft of spacecraftByKey.values()) {
    if (!spacecraft || !['fighter', 'bomber'].includes(spacecraft.role) || spacecraft.speed <= 0) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Selected spacecraft cannot attack');
    }
  }
  const [slowestKey] = groups.reduce((best, group) =>
    (spacecraftByKey.get(group[0])?.speed ?? 0) < (spacecraftByKey.get(best[0])?.speed ?? 0)
      ? group
      : best
  );
  const totalAmount = groups.reduce((sum, [, amount]) => sum + amount, 0);
  const crew = groups.reduce(
    (sum, [key, amount]) => sum + amount * (spacecraftByKey.get(key)?.crew ?? 0),
    0
  );
  return { groups, slowestKey, totalAmount, crew };
}

/**
 * Locks the groups at the station, in key order; one short group aborts the whole fleet. Returns
 * the fleet row id per key.
 */
export async function reserveFleet(
  tx: Tx,
  stationId: string,
  groups: [string, number][]
): Promise<Map<string, string>> {
  await assertRoomInFlight(
    tx,
    stationId,
    groups.map(([spacecraftKey, amount]) => ({ spacecraftKey, amount }))
  );
  const rows = await listStationSpacecraftIdsByKeys(
    tx,
    stationId,
    groups.map(([key]) => key)
  );
  const rowIdByKey = new Map(rows.map((row) => [row.spacecraftKey, row.id]));
  for (const [key, amount] of groups) {
    const rowId = rowIdByKey.get(key);
    const locked = rowId ? await reserveSpacecraft(tx, rowId, amount) : false;
    if (!locked) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Not enough spacecraft available');
    }
  }
  return rowIdByKey;
}
