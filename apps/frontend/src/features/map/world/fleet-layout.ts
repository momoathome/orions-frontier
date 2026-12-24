import {
  isSilhouetteKey,
  silhouetteLength,
  type SilhouetteKey,
} from '../../../shared/lib/ship-silhouettes.js';

// How many ships of a fleet the map draws, and where each one flies.

/** Most ships drawn per fleet; the exact numbers stand in the report. */
const MAX_SHIPS = 60;
/** Room around a ship, in ship lengths. */
const SPACING = 1.3;
const MIN_WIDTH = 160;

export interface ShipGroup {
  /** Null for ships whose type the viewer does not know. */
  key: SilhouetteKey | null;
  amount: number;
  lost: number;
}

/** An unidentified ship takes the room of a light fighter. */
export const shipLength = (key: SilhouetteKey | null): number =>
  key === null ? 9 : silhouetteLength(key);

/** One for one up to ten ships of a type, then ever slower. */
const visibleShips = (amount: number) =>
  amount <= 10 ? amount : Math.round(10 + 7 * Math.log2(amount / 10));

/**
 * The groups as drawn: every type keeps at least one ship, and a partial loss shows at least one
 * wreck and one survivor wherever two ships are drawn.
 */
export function sampleGroups(groups: ShipGroup[]): ShipGroup[] {
  const present = groups.filter((group) => group.amount > 0);
  const wanted = present.reduce((sum, group) => sum + visibleShips(group.amount), 0);
  const share = Math.min(1, MAX_SHIPS / Math.max(1, wanted));
  return present.map(({ key, amount, lost }) => {
    const shown = Math.max(1, Math.floor(visibleShips(amount) * share));
    if (lost <= 0 || lost >= amount) return { key, amount: shown, lost: lost > 0 ? shown : 0 };
    const wrecks = Math.round((shown * lost) / amount);
    return { key, amount: shown, lost: Math.min(shown - 1, Math.max(1, wrecks)) };
  });
}

/** A fleet from the server as groups without losses; unknown keys are skipped. */
export const fleetGroups = (
  fleet: Record<string, number>,
  losses: Record<string, number> = {}
): ShipGroup[] =>
  Object.entries(fleet).flatMap(([key, amount]) =>
    amount > 0 && isSilhouetteKey(key) ? [{ key, amount, lost: losses[key] ?? 0 }] : []
  );

export interface FormationSlot {
  /** Behind the front line. */
  depth: number;
  lateral: number;
}

/**
 * Rows without overlap, in the order given: the first ships form the front row, each row filled
 * from the middle outwards.
 */
export function formationSlots(lengths: number[]): { slots: FormationSlot[]; depth: number } {
  const cells = lengths.map((length) => length * SPACING + 2);
  const width = Math.max(
    MIN_WIDTH,
    Math.sqrt(2 * cells.reduce((sum, cell) => sum + cell * cell, 0))
  );
  const slots: FormationSlot[] = [];
  let depth = 0;
  for (let next = 0; next < cells.length;) {
    let rowDepth = 0;
    let left = 0;
    let right = 0;
    const row: number[] = [];
    while (next < cells.length) {
      const cell = cells[next] ?? 0;
      if (row.length > 0 && right - left + cell > width) break;
      if (row.length === 0) {
        left = -cell / 2;
        right = cell / 2;
        row.push(0);
      } else if (right <= -left) {
        row.push(right + cell / 2);
        right += cell;
      } else {
        row.push(left - cell / 2);
        left -= cell;
      }
      rowDepth = Math.max(rowDepth, cell);
      next += 1;
    }
    const middle = (left + right) / 2;
    for (const lateral of row) {
      slots.push({ depth: depth + rowDepth / 2, lateral: lateral - middle });
    }
    depth += rowDepth;
  }
  return { slots, depth };
}
