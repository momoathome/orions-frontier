import { defenseUpgradeKeys, isOneOf } from '@orions-frontier/shared';

/** Level of the highest defense upgrade: it sets how fast their shared damage heals. */
export const highestDefenseLevel = (rows: readonly { buildingKey: string; level: number }[]) =>
  Math.max(
    0,
    ...rows.filter((row) => isOneOf(defenseUpgradeKeys, row.buildingKey)).map((row) => row.level)
  );
