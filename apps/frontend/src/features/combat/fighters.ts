import type { StationDetail } from '../station/index.js';

/** Fighters and bombers of a station with at least one ready: what can attack or give support. */
export const readyFighters = (detail: StationDetail | undefined) =>
  (detail?.fleet?.spacecrafts ?? []).filter(
    (entry) =>
      (entry.definition.role === 'fighter' || entry.definition.role === 'bomber') &&
      entry.amount > entry.lockedAmount
  );
