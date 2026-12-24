import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import type {
  FrontierTarget,
  SectorMapResponse,
  SectorSlot,
  StarClass,
} from '@orions-frontier/shared';
import { sectorAt, sectorBounds } from '../../../shared/lib/slot-map.js';
import { FOG_ALPHA, FOG_RGB, fogImage, smoothstep } from './fog.js';
import { glowTexture, hash } from './glow.js';
import { CORONA_PX, CORONA_REACH, coronaTexture, starTexture } from './star-texture.js';

const FRAME_REACH = 10_000_000;

const STARS_PER_SECTOR = 400;
/** Stars move this much slower than the world, a hint of depth. */
const STAR_PARALLAX = 0.05;
/** Glow texture size in pixels; stars scale it to a few screen pixels. */
const GLOW_PX = 64;

const STAR_TINT: Record<StarClass, number> = {
  red: 0xff6a4a,
  orange: 0xffa552,
  yellow: 0xffe08a,
  white: 0xeef2ff,
  blue: 0x9cc4ff,
};
/** The star's wide halo never shrinks below this many screen pixels, so it marks the sector. */
const HALO_MIN_PX = 90;

interface StarVisual {
  body: Sprite;
  corona: Sprite;
  halo: Sprite;
  radius: number;
  phase: number;
}

/** The starfield steps back while zoomed out, between these zooms. */
const SKY_QUIET_ZOOM = 0.2;
const SKY_FULL_ZOOM = 0.6;
/** Slot rings fade from quiet (zoomed out) to full strength (zoomed in) between these zooms. */
const SLOT_QUIET_ZOOM = 0.08;
const SLOT_FULL_ZOOM = 0.25;

/** Fog over everything outside the known sectors, a starfield inside them, and station slots. */
export class SectorLayer {
  readonly container = new Container();
  private stars = new Container();
  /** Sector stars: scenery between the starfield and the fog. */
  private bodies = new Container();
  private starVisuals: StarVisual[] = [];
  /** Screen diameter in pixels per star, in child order. */
  private starPixels: number[] = [];
  private fogFrame = new Graphics();
  private fog = new Sprite();
  private frontierGlow = new Sprite(glowTexture());
  private slots = new Graphics();
  private slotHover = new Graphics();
  private map: SectorMapResponse | null = null;
  /** The sectors the fog and scenery were drawn for; both only change with them. */
  private drawnSectors = '';
  private zoom = 0;
  private hoveredSlotId: string | null = null;
  private hoveredFrontier: FrontierTarget | null = null;

  constructor() {
    this.frontierGlow.anchor.set(0.5);
    this.frontierGlow.tint = 0x35d8ff;
    this.frontierGlow.alpha = 0.16;
    this.frontierGlow.visible = false;
    this.container.addChild(
      this.stars,
      this.bodies,
      this.fogFrame,
      this.fog,
      this.frontierGlow,
      this.slots,
      this.slotHover
    );
  }

  setMap(map: SectorMapResponse): void {
    this.map = map;
    // Every finished mission or research reloads the map, mostly with the same sectors.
    const sectors = JSON.stringify([map.sectorSize, map.sectors]);
    if (sectors !== this.drawnSectors) {
      this.drawnSectors = sectors;
      this.drawFog(map);
      this.drawStars(map);
      this.drawBodies(map);
    }
    this.zoom = 0; // forces the star scale update on the next frame
    const g = this.slots.clear();
    // Occupied slots show their station through the station layer.
    for (const slot of map.slots) {
      if (slot.state === 'free') {
        g.circle(slot.x, slot.y, 60).stroke({ color: 0x7ee0a1, alpha: 0.7, width: 5 });
      } else if (slot.state === 'reserved') {
        g.circle(slot.x, slot.y, 60).stroke({ color: 0xf5b14c, alpha: 0.6, width: 5 });
        g.circle(slot.x, slot.y, 14).fill({ color: 0xf5b14c, alpha: 0.6 });
      }
    }
    this.hoveredSlotId = null;
    this.hoveredFrontier = null;
    this.slotHover.clear();
    this.frontierGlow.visible = false;
  }

  /** Call each frame: parallax, screen-sized stars and the slot ring strength follow the camera. */
  update(cameraX: number, cameraY: number, zoom: number, now: number): void {
    this.stars.position.set(cameraX * STAR_PARALLAX, cameraY * STAR_PARALLAX);
    for (const star of this.starVisuals) {
      // A slow breath of a few percent and a barely visible turn of the surface.
      const breath = 1 + Math.sin(now / 1_400 + star.phase) * 0.04;
      star.corona.scale.set((star.radius * 2 * CORONA_REACH * breath) / CORONA_PX);
      star.corona.rotation = star.phase - now / 240_000;
      star.body.rotation = now / 600_000 + star.phase;
    }
    if (zoom === this.zoom) return;
    this.zoom = zoom;
    for (const star of this.starVisuals) {
      star.halo.scale.set(Math.max(star.radius * 9, HALO_MIN_PX / zoom) / GLOW_PX);
    }
    this.stars.children.forEach((star, index) => {
      star.scale.set((this.starPixels[index] ?? 2) / (GLOW_PX * zoom));
    });
    // Zoomed out the sky crowds together and would compete with the asteroids.
    this.stars.alpha = 0.35 + 0.65 * smoothstep(SKY_QUIET_ZOOM, SKY_FULL_ZOOM, zoom);
    this.slots.alpha = 0.3 + 0.7 * smoothstep(SLOT_QUIET_ZOOM, SLOT_FULL_ZOOM, zoom);
  }

  /** Highlights the free slot, or else the frontier sector, under the pointer. */
  setHover(slot: SectorSlot | null, frontier: FrontierTarget | null): void {
    if ((slot?.id ?? null) !== this.hoveredSlotId) {
      this.hoveredSlotId = slot?.id ?? null;
      this.slotHover.clear();
      if (slot) {
        this.slotHover
          .circle(slot.x, slot.y, 80)
          .fill({ color: 0x7ee0a1, alpha: 0.12 })
          .stroke({ color: 0x7ee0a1, alpha: 1, width: 8 });
      }
    }
    const target = slot ? null : frontier;
    if (target === this.hoveredFrontier || !this.map) return;
    this.hoveredFrontier = target;
    this.frontierGlow.visible = target !== null;
    if (target) {
      const box = sectorBounds(target, this.map.sectorSize);
      this.frontierGlow.position.set(box.x + box.width / 2, box.y + box.height / 2);
      this.frontierGlow.scale.set((box.width * 1.3) / GLOW_PX);
    }
  }

  private drawBodies(map: SectorMapResponse): void {
    for (const body of this.bodies.removeChildren()) body.destroy();
    this.starVisuals = [];
    const glow = glowTexture();
    const sprite = (texture: Texture, x: number, y: number, diameter: number, tint: number) => {
      const result = new Sprite(texture);
      result.anchor.set(0.5);
      result.position.set(x, y);
      result.width = result.height = diameter;
      result.tint = tint;
      this.bodies.addChild(result);
      return result;
    };
    for (const { sectorX, sectorY, features } of map.sectors) {
      const { star } = features;
      if (star) {
        const tint = STAR_TINT[star.starClass];
        const halo = sprite(glow, star.x, star.y, star.radius * 9, tint);
        halo.alpha = 0.22;
        halo.blendMode = 'add';
        const corona = sprite(
          coronaTexture(),
          star.x,
          star.y,
          star.radius * 2 * CORONA_REACH,
          tint
        );
        corona.alpha = 0.8;
        corona.blendMode = 'add';
        const body = sprite(starTexture(star.starClass), star.x, star.y, star.radius * 2, 0xffffff);
        this.starVisuals.push({
          body,
          corona,
          halo,
          radius: star.radius,
          phase: hash(sectorX, sectorY, 41) * 6.28,
        });
      }
    }
  }

  private drawStars(map: SectorMapResponse): void {
    for (const star of this.stars.removeChildren()) star.destroy();
    this.starPixels = [];
    const texture = glowTexture();
    for (const sector of map.sectors) {
      const box = sectorBounds(sector, map.sectorSize);
      for (let index = 0; index < STARS_PER_SECTOR; index += 1) {
        const roll = (salt: number) => hash(sector.sectorX * 977 + index, sector.sectorY, salt);
        const star = new Sprite(texture);
        star.anchor.set(0.5);
        star.position.set(box.x + roll(1) * box.width, box.y + roll(2) * box.height);
        // Most stay quiet; the few bright ones give the sky its depth.
        star.alpha = 0.25 + roll(4) ** 4 * 0.75;
        star.tint = roll(5) < 0.2 ? 0xbcd6ff : 0xffffff;
        this.starPixels.push(3 + roll(3) * 2 + roll(4) ** 4 * 3);
        this.stars.addChild(star);
      }
    }
  }

  private drawFog(map: SectorMapResponse): void {
    const { area, cell, width, height, data } = fogImage(map);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.putImageData(new ImageData(data, width, height), 0, 0);

    const previous = this.fog.texture;
    this.fog.texture = Texture.from(canvas);
    if (previous !== Texture.EMPTY) previous.destroy(true);
    this.fog.position.set(area.x, area.y);
    this.fog.scale.set(cell);

    this.fogFrame
      .clear()
      .rect(-FRAME_REACH, -FRAME_REACH, FRAME_REACH * 2, FRAME_REACH * 2)
      .fill({ color: (FOG_RGB[0] << 16) | (FOG_RGB[1] << 8) | FOG_RGB[2], alpha: FOG_ALPHA })
      .rect(area.x, area.y, area.width, area.height)
      .cut();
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
    this.fogFrame.clear();
    this.slots.clear();
    this.slotHover.clear();
    this.frontierGlow.visible = false;
    for (const star of this.stars.removeChildren()) star.destroy();
    this.starPixels = [];
    for (const body of this.bodies.removeChildren()) body.destroy();
    this.starVisuals = [];
    const previous = this.fog.texture;
    this.fog.texture = Texture.EMPTY;
    if (previous !== Texture.EMPTY) previous.destroy(true);
    this.map = null;
    this.drawnSectors = '';
  }
}
