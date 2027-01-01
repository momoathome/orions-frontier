import {
  getBuilding,
  getDefenseUpgrade,
  getResearchDefinition,
  getSpacecraft,
  isResearchKey,
} from '@orions-frontier/game-config';
import {
  buildingKeys,
  defenseUpgradeKeys,
  isOneOf,
  type QueuedJobKind,
} from '@orions-frontier/shared';

export const shipName = (key: string): string => getSpacecraft(key)?.name ?? key;

/** Name of a building, defense upgrade or research, as queued jobs only carry its key. */
export function upgradeName(kind: QueuedJobKind, key: string): string {
  if (kind === 'building' && isOneOf(buildingKeys, key)) return getBuilding(key).name;
  if (kind === 'defense' && isOneOf(defenseUpgradeKeys, key)) return getDefenseUpgrade(key).name;
  return isResearchKey(key) ? (getResearchDefinition(key)?.name ?? key) : key;
}
