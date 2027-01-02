import { buildingKeys, isOneOf } from '@orions-frontier/shared';

/** From this integrity on the Core cannot be destroyed. */
export const CORE_PROTECTION_INTEGRITY = 50;

/** The highest level ever; a level set by hand can lie above the stored peak. */
export const peakLevelOf = (row?: { level: number; peakLevel: number }): number =>
  row ? Math.max(row.level, row.peakLevel) : 0;

/**
 * Percent of the building levels above 1 that still stand, out of those at each building's peak.
 * Every level counts the same; the station defense does not count. Rounded down, so the shown
 * value and the Core protection always agree.
 */
export function stationIntegrity(
  rows: readonly { buildingKey: string; level: number; peakLevel: number }[]
): number {
  const above = (level: number) => Math.max(0, level - 1);
  const buildings = rows.filter((row) => isOneOf(buildingKeys, row.buildingKey));
  const peak = buildings.reduce((sum, row) => sum + above(peakLevelOf(row)), 0);
  const standing = buildings.reduce((sum, row) => sum + above(row.level), 0);
  return peak === 0 ? 100 : Math.floor((standing * 100) / peak);
}

export const isCoreProtected = (integrity: number): boolean =>
  integrity >= CORE_PROTECTION_INTEGRITY;

/** What outsiders see: the upper bound of the quarter the integrity falls into. */
export const coarseIntegrity = (integrity: number): number =>
  integrity <= 0 ? 0 : Math.ceil(integrity / 25) * 25;
