import { computed, ref } from 'vue';
import { getBuilding, getSpacecraft } from '@orions-frontier/game-config';
import { DEFAULT_BOMB_TARGET, type BombTarget } from '@orions-frontier/shared';

export const bombTargetName = (target: BombTarget): string =>
  target === 'station_defense' ? 'Station defense' : getBuilding(target).name;

/**
 * The target of an attack dialog. `aim` is the part of the forecast and launch request that names
 * it: always read off the fleet, so it is empty without a bomber, however the last one left. The
 * choice itself stays for when bombers come back.
 */
export function useBombTarget(fleet: () => Record<string, number>) {
  const bombTarget = ref(DEFAULT_BOMB_TARGET);
  const hasBombers = computed(() =>
    Object.entries(fleet()).some(
      ([key, amount]) => amount > 0 && getSpacecraft(key)?.role === 'bomber'
    )
  );
  const aim = computed(() => (hasBombers.value ? { bombTarget: bombTarget.value } : {}));
  return { bombTarget, hasBombers, aim };
}

/** What a hit on the target does to its owner, for the attack dialog. */
const EFFECTS: Record<BombTarget, string> = {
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

/** "3", or "2–4". */
export const rangeText = ({ min, max }: { min: number; max: number }): string =>
  min === max ? String(min) : `${min}–${max}`;

export const coreProtectionText = (coreProtected: boolean): string =>
  coreProtected ? 'Core protected' : 'Core unprotected';
