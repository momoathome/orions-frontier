import { applySiegeDamage, currentDamage } from '@orions-frontier/game-config';
import {
  entriesOf,
  type BuildingKey,
  type DefenseUpgradeKey,
  type LostLevels,
  type ResourceMap,
} from '@orions-frontier/shared';
import type { Tx } from '../../lib/db/index.js';
import type { QueueJobDroppedEvent } from '../../lib/completion-events.js';
import { touchAllianceCoverage } from '../alliance/index.js';
import { advanceStationQueue } from './construction.js';
import { highestDefenseLevel, peakLevelOf } from './peak-level.js';
import { toResourceMap } from './research-queue.js';
import { creditStationResources, takeStorageOverflow } from './resources.js';
import {
  listStationBuildings,
  updateStationBuilding,
  type StationBuildingRow,
} from './repositories/station-buildings.js';
import { updateStation } from './repositories/stations.js';

interface DamagedStation {
  id: string;
  userId: string;
  defenseDamage: number;
  defenseDamagedAt: Date | null;
}

/**
 * Takes the levels one wave shoots off a building or the station defense and keeps the leftover
 * damage. Call under the station lock, then `settleLostLevels` unless the station falls.
 */
export async function damageStationTarget(
  tx: Tx,
  station: DamagedStation,
  target: BuildingKey | 'station_defense',
  damage: number,
  at: Date
): Promise<{ lost: LostLevels; leftover: number }> {
  const rows = new Map((await listStationBuildings(tx, station.id)).map((r) => [r.buildingKey, r]));
  const levels: Partial<Record<BuildingKey | DefenseUpgradeKey, number>> = Object.fromEntries(
    [...rows].map(([key, row]) => [key, row.level])
  );
  const hit = rows.get(target);
  const earlier =
    target === 'station_defense'
      ? currentDamage(
          station.defenseDamage,
          station.defenseDamagedAt,
          at,
          highestDefenseLevel([...rows.values()])
        )
      : currentDamage(hit?.damage ?? 0, hit?.damagedAt ?? null, at, hit?.level ?? 0);
  const result = applySiegeDamage(target, levels, earlier + damage);

  const lost: LostLevels = {};
  for (const [key, to] of entriesOf(result.levels)) {
    const row = rows.get(key);
    if (!row || to >= row.level) continue;
    lost[key] = { from: row.level, to };
    await updateStationBuilding(tx, row.id, {
      level: to,
      peakLevel: peakLevelOf(row),
      updatedAt: at,
    });
  }
  const { leftover } = result;
  const damagedAt = leftover > 0 ? at : null;
  if (target === 'station_defense') {
    await updateStation(tx, station.id, { defenseDamage: leftover, defenseDamagedAt: damagedAt });
  } else if (hit) {
    await updateStationBuilding(tx, hit.id, { damage: leftover, damagedAt });
  }
  return { lost, leftover };
}

/**
 * What follows from lost levels: running upgrades of them stop with a refund and their waiting
 * levels are dropped, the alliance radar shrinks with the scanner, and a smaller Warehouse spills
 * what no longer fits. Returns the spill for the debris field of the battle.
 */
export async function settleLostLevels(
  tx: Tx,
  station: DamagedStation,
  lost: LostLevels,
  at: Date
): Promise<{ overflow: ResourceMap; dropped: QueueJobDroppedEvent[] }> {
  const keys = Object.keys(lost);
  if (keys.length === 0) return { overflow: {}, dropped: [] };
  const stopped = (await listStationBuildings(tx, station.id)).filter(
    (row) => row.upgradeEndsAt && keys.includes(row.buildingKey)
  );
  for (const row of stopped) await stopUpgrade(tx, station.id, row, at);
  // Also drops waiting jobs whose requirement fell away, like any other change of the levels.
  const { dropped } = await advanceStationQueue(tx, station, at);
  if (keys.includes('scanner')) await touchAllianceCoverage(tx, station.userId);
  const overflow = keys.includes('warehouse') ? await takeStorageOverflow(tx, station.id) : {};
  return { overflow, dropped };
}

async function stopUpgrade(tx: Tx, stationId: string, row: StationBuildingRow, at: Date) {
  await updateStationBuilding(tx, row.id, {
    upgradeEndsAt: null,
    upgradePaidCost: null,
    updatedAt: at,
  });
  await creditStationResources(tx, stationId, toResourceMap(row.upgradePaidCost ?? []));
}
