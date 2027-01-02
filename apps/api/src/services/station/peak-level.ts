import { defenseUpgradeKeys, isOneOf } from '@orions-frontier/shared';

/** The highest level ever; a level set by hand can lie above the stored peak. */
export const peakLevelOf = (row?: { level: number; peakLevel: number }) =>
  row ? Math.max(row.level, row.peakLevel) : 0;

/** Level of the highest defense upgrade: it sets how fast their shared damage heals. */
export const highestDefenseLevel = (rows: readonly { buildingKey: string; level: number }[]) =>
  Math.max(
    0,
    ...rows.filter((row) => isOneOf(defenseUpgradeKeys, row.buildingKey)).map((row) => row.level)
  );
