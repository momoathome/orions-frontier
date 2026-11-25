import { Container, Graphics } from 'pixi.js';
import type { FrontierTarget, SectorMapResponse, SectorSlot } from '@orions-frontier/shared';
import { sectorAt, sectorBounds } from '../../../shared/lib/slot-map.js';

/** Sector borders, the unknown frontier ring and free or reserved station slots. */
export class SectorLayer {
  readonly container = new Container();
  private graphics = new Graphics();
  private map: SectorMapResponse | null = null;

  constructor() {
    this.container.addChild(this.graphics);
  }

  setMap(map: SectorMapResponse): void {
    this.map = map;
    const g = this.graphics.clear();
    for (const sector of map.sectors) {
      const box = sectorBounds(sector, map.sectorSize);
      g.rect(box.x, box.y, box.width, box.height).stroke({
        color: 0x5b7a99,
        alpha: 0.35,
        width: 6,
      });
    }
    for (const target of map.targets) {
      const box = sectorBounds(target, map.sectorSize);
      g.rect(box.x, box.y, box.width, box.height)
        .fill({ color: 0x0a1424, alpha: 0.55 })
        .stroke({ color: 0x3fb6d6, alpha: 0.25, width: 6 });
    }
    // Occupied slots show their station through the station layer.
    for (const slot of map.slots) {
      if (slot.state === 'free') {
        g.circle(slot.x, slot.y, 60).stroke({ color: 0x7ee0a1, alpha: 0.7, width: 5 });
      } else if (slot.state === 'reserved') {
        g.circle(slot.x, slot.y, 60).stroke({ color: 0xf5b14c, alpha: 0.6, width: 5 });
        g.circle(slot.x, slot.y, 14).fill({ color: 0xf5b14c, alpha: 0.6 });
      }
    }
  }

  /** A free slot near the point; reserved and occupied slots cannot be colonized. */
  hitSlot(x: number, y: number, tolerance: number): SectorSlot | null {
    return (
      this.map?.slots.find(
        (slot) =>
          slot.state === 'free' && Math.hypot(x - slot.x, y - slot.y) <= Math.max(60, tolerance)
      ) ?? null
    );
  }

  hitFrontier(x: number, y: number): FrontierTarget | null {
    return this.map ? sectorAt(this.map.targets, this.map.sectorSize, { x, y }) : null;
  }

  clear(): void {
    this.graphics.clear();
    this.map = null;
  }
}
