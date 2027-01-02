import { buildingKeys, isOneOf } from '@orions-frontier/shared';

/** From this integrity on the Core cannot be destroyed; see `isCoreProtected` for the exception. */
export const CORE_PROTECTION_INTEGRITY = 50;

/** The highest level ever; a level set by hand can lie above the stored peak. */
export const peakLevelOf = (row?: { level: number; peakLevel: number }): number =>
  row ? Math.max(row.level, row.peakLevel) : 0;

interface LevelRow {
  buildingKey: string;
  level: number;
  peakLevel: number;
}

/** Building levels above 1 that stand now and at each building's peak; the defense does not count. */
function levelsAboveOne(rows: readonly LevelRow[]): { standing: number; peak: number } {
  const above = (level: number) => Math.max(0, level - 1);
  const buildings = rows.filter((row) => isOneOf(buildingKeys, row.buildingKey));
  return {
    standing: buildings.reduce((sum, row) => sum + above(row.level), 0),
    peak: buildings.reduce((sum, row) => sum + above(peakLevelOf(row)), 0),
  };
}

/**
 * Percent of the building levels above 1 that still stand, out of those at each building's peak.
 * Every level counts the same. Rounded down, so just below half never shows as 50; 100 for a
 * station that never had a level above 1.
 */
export function stationIntegrity(rows: readonly LevelRow[]): number {
  const { standing, peak } = levelsAboveOne(rows);
  return peak === 0 ? 100 : Math.floor((standing * 100) / peak);
}

/** A station that never had a building above level 1 has an unprotected Core despite its 100 %. */
export const isCoreProtected = (rows: readonly LevelRow[]): boolean =>
  levelsAboveOne(rows).peak > 0 && stationIntegrity(rows) >= CORE_PROTECTION_INTEGRITY;

/** What outsiders see: the upper bound of the quarter the integrity falls into. */
export const coarseIntegrity = (integrity: number): number =>
  integrity <= 0 ? 0 : Math.ceil(integrity / 25) * 25;
