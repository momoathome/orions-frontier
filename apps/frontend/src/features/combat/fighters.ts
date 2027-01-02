import type { StationDetail } from '../station/index.js';

/** All fighters and bombers of a station, docked or away. */
const combatShips = (detail: StationDetail | undefined) =>
  (detail?.fleet?.spacecrafts ?? []).filter(
    ({ definition }) => definition.role === 'fighter' || definition.role === 'bomber'
  );

/** Fighters and bombers of a station with at least one ready: what can attack or give support. */
export const readyFighters = (detail: StationDetail | undefined) =>
  combatShips(detail).filter((entry) => entry.amount > entry.lockedAmount);

/** How many combat ships can leave the station now, or why none can. */
export function readyText(detail: StationDetail | undefined): string {
  if (!detail?.fleet) return 'Loading…';
  const ships = combatShips(detail);
  const total = ships.reduce((sum, entry) => sum + entry.amount, 0);
  const ready = ships.reduce((sum, entry) => sum + entry.amount - entry.lockedAmount, 0);
  if (ready > 0) return `${ready} ready`;
  return total > 0 ? `All ${total} away` : 'No combat ships';
}
