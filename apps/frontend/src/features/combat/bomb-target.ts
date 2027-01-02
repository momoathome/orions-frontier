import { getBuilding } from '@orions-frontier/game-config';
import { isOneOf, buildingKeys, type BombTarget } from '@orions-frontier/shared';

export const bombTargetName = (target: BombTarget): string => {
  if (target === 'integrity') return 'Integrity';
  return target === 'station_defense' ? 'Station defense' : getBuilding(target).name;
};

/** What a hit on the target does to its owner, for the attack dialog. */
const EFFECTS: Record<BombTarget, string> = {
  integrity: 'The fastest way to destroy the station.',
  station_defense: 'Lowers the defense your next wave meets. The highest upgrade falls first.',
  core: 'Slows down every building and defense upgrade.',
  shipyard: 'Slows down ship building and can lock ship classes.',
  warehouse: 'Shrinks storage and its protected part. What no longer fits becomes debris.',
  scanner: 'Shrinks the scan range, also for the alliance radar.',
  dock: 'Grounds miners and freighters that no longer fit.',
  hangar: 'Grounds warships that no longer fit. They still defend the station.',
  laboratory: 'Slows down research and can lock a research tier.',
};
export const bombTargetEffect = (target: BombTarget): string => EFFECTS[target];

export const isBuildingTarget = (target: BombTarget) => isOneOf(buildingKeys, target);

/** "3", or "2–4". */
export const rangeText = ({ min, max }: { min: number; max: number }): string =>
  min === max ? String(min) : `${min}–${max}`;
