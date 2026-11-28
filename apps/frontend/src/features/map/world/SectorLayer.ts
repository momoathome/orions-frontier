import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import type {
  FrontierTarget,
  SectorMapResponse,
  SectorSlot,
  StarClass,
} from '@orions-frontier/shared';
import { mapBounds, sectorAt, sectorBounds } from '../../../shared/lib/slot-map.js';
import { discTexture, glowTexture, hash, valueNoise } from './glow.js';

/** Fog base, darker than open space (0x070b14), so the unknown recedes. */
const FOG_RGB = [3, 5, 10] as const;
const FOG_ALPHA = 0.97;
/** Faint nebula tint the fog grain adds on top of the base. */
const NEBULA_RGB = [9, 15, 28] as const;
/** Faint cyan rim along the fog edge, where drones can reach into the unknown. */
const RIM_RGB = [53, 216, 255] as const;
/** World units per fog canvas pixel; the canvas stays below 1024 px as the world grows. */
const FOG_CELL = 60;
const FOG_MAX_PX = 1_024;
/** Fog canvas reach beyond the known sectors; past it a plain frame continues the fog. */
const FOG_PAD_SECTORS = 3;
/** Soft fog edge and how far noise frays it, in world units. */
const FOG_EDGE = 1_500;
const FOG_FRAY = 1_800;
const FRAME_REACH = 10_000_000;

const STARS_PER_SECTOR = 140;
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

/** Slot rings fade from quiet (zoomed out) to full strength (zoomed in) between these zooms. */
const SLOT_QUIET_ZOOM = 0.08;
const SLOT_FULL_ZOOM = 0.25;

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** Fog over everything outside the known sectors, a starfield inside them, and station slots. */
export class SectorLayer {
  readonly container = new Container();
  private stars = new Container();
  /** Sector stars: scenery between the starfield and the fog. */
  private bodies = new Container();
  private starVisuals: StarVisual[] = [];
  /** `star.webp` once loaded; until then a drawn disc stands in. */
  private starTexture: Texture | null = null;
  /** Screen diameter in pixels per star, in child order. */
  private starPixels: number[] = [];
  private fogFrame = new Graphics();
  private fog = new Sprite();
  private frontierGlow = new Sprite(glowTexture());
  private slots = new Graphics();
  private slotHover = new Graphics();
  private map: SectorMapResponse | null = null;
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
    this.drawFog(map);
    this.drawStars(map);
    this.drawBodies(map);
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
      star.corona.scale.set((star.radius * 3.2 * breath) / GLOW_PX);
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

  setStarTexture(texture: Texture): void {
    this.starTexture = texture;
    if (this.map) this.drawBodies(this.map);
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
        const corona = sprite(glow, star.x, star.y, star.radius * 3.2, tint);
        corona.alpha = 0.75;
        corona.blendMode = 'add';
        // The image is self-lit and pale, so the tint gives it the class color.
        const body = sprite(
          this.starTexture ?? discTexture(),
          star.x,
          star.y,
          star.radius * 2,
          tint
        );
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
        star.alpha = 0.12 + roll(4) ** 2 * 0.45;
        star.tint = roll(5) < 0.2 ? 0xbcd6ff : 0xffffff;
        this.starPixels.push(2 + roll(3) * 3);
        this.stars.addChild(star);
      }
    }
  }

  private drawFog(map: SectorMapResponse): void {
    const { width: sectorW, height: sectorH } = map.sectorSize;
    const known = mapBounds(map);
    const area = {
      x: known.x - FOG_PAD_SECTORS * sectorW,
      y: known.y - FOG_PAD_SECTORS * sectorH,
      width: known.width + 2 * FOG_PAD_SECTORS * sectorW,
      height: known.height + 2 * FOG_PAD_SECTORS * sectorH,
    };
    const cell = Math.max(FOG_CELL, Math.max(area.width, area.height) / FOG_MAX_PX);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(area.width / cell);
    canvas.height = Math.ceil(area.height / cell);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const keyOf = (x: number, y: number) => `${x},${y}`;
    const knownSet = new Set(map.sectors.map((s) => keyOf(s.sectorX, s.sectorY)));
    // Signed distance to the known area's border: negative inside, positive in the fog. Only the
    // 3×3 neighbourhood can hold the nearest sector of the other kind within the fog edge.
    const borderDistance = (wx: number, wy: number) => {
      const sx = Math.round(wx / sectorW);
      const sy = Math.round(wy / sectorH);
      const inside = knownSet.has(keyOf(sx, sy));
      let best = 2 * sectorW;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (knownSet.has(keyOf(sx + dx, sy + dy)) === inside) continue;
          const left = (sx + dx - 0.5) * sectorW;
          const top = (sy + dy - 0.5) * sectorH;
          const ox = Math.max(left - wx, 0, wx - left - sectorW);
          const oy = Math.max(top - wy, 0, wy - top - sectorH);
          best = Math.min(best, Math.hypot(ox, oy));
        }
      }
      return inside ? -best : best;
    };

    const image = ctx.createImageData(canvas.width, canvas.height);
    const fadeBand = FOG_PAD_SECTORS * sectorW * 0.5;
    for (let py = 0; py < canvas.height; py += 1) {
      const wy = area.y + (py + 0.5) * cell;
      for (let px = 0; px < canvas.width; px += 1) {
        const wx = area.x + (px + 0.5) * cell;
        const fray = valueNoise(wx, wy, 1_400, 11) * 0.65 + valueNoise(wx, wy, 500, 12) * 0.35;
        const fog = smoothstep(-500, FOG_EDGE, borderDistance(wx, wy) + (fray - 0.5) * FOG_FRAY);
        // Fine nebula grain; it fades out toward the canvas edge so the plain frame joins seamlessly.
        const grain =
          valueNoise(wx, wy, 3_200, 21) * 0.5 +
          valueNoise(wx, wy, 1_100, 22) * 0.3 +
          valueNoise(wx, wy, 380, 23) * 0.2;
        const border = Math.min(
          wx - area.x,
          wy - area.y,
          area.x + area.width - wx,
          area.y + area.height - wy
        );
        const nebula = grain ** 2.2 * Math.min(1, border / fadeBand);
        const rim = Math.max(0, 1 - Math.abs(fog - 0.4) / 0.3) * 0.16;
        // Dither hides the 8-bit banding of such dark tones.
        const dither = hash(px, py, 31) - 0.5;
        const index = (py * canvas.width + px) * 4;
        for (let channel = 0; channel < 3; channel += 1) {
          const base = (FOG_RGB[channel] ?? 0) + (NEBULA_RGB[channel] ?? 0) * nebula;
          image.data[index + channel] = base + ((RIM_RGB[channel] ?? 0) - base) * rim + dither;
        }
        image.data[index + 3] = 255 * Math.max(fog * FOG_ALPHA, rim * 0.6) + dither;
      }
    }
    ctx.putImageData(image, 0, 0);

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
  }
}
