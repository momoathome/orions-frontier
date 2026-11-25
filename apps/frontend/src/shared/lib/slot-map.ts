import type { SlotMapResponse } from '@orions-frontier/shared';

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** World rectangle of a sector; sector coordinates name its center. */
export const sectorBounds = (
  sector: { sectorX: number; sectorY: number },
  size: SlotMapResponse['sectorSize']
): Bounds => ({
  x: sector.sectorX * size.width - size.width / 2,
  y: sector.sectorY * size.height - size.height / 2,
  width: size.width,
  height: size.height,
});

/** Rectangle around every known sector. */
export function mapBounds(map: SlotMapResponse): Bounds {
  const boxes = map.sectors.map((sector) => sectorBounds(sector, map.sectorSize));
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
}

/** The pilot's earlier choice while it is still free, else the server's preselection. */
export function pickInitialSlot(map: SlotMapResponse, previousId?: string | null): string | null {
  const previous = map.slots.find((slot) => slot.id === previousId);
  return previous?.state === 'free' ? previous.id : map.preselectedSlotId;
}
