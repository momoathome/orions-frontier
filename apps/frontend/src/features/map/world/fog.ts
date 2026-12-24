import type { SectorMapResponse } from '@orions-frontier/shared';
import { mapBounds, type Bounds } from '../../../shared/lib/slot-map.js';
import { hash } from './glow.js';

// The fog over everything outside the known sectors, as plain pixels. It covers up to a million of
// them while the map waits, so noise is interpolated along rows and clear space is skipped.

/** Fog base, darker than open space (0x070b14), so the unknown recedes. */
export const FOG_RGB = [3, 5, 10] as const;
export const FOG_ALPHA = 0.97;
/** Faint nebula tint the fog grain adds on top of the base. */
const NEBULA_RGB = [9, 15, 28] as const;
/** Faint cyan rim along the fog edge, where drones can reach into the unknown. */
const RIM_RGB = [53, 216, 255] as const;
/** World units per fog pixel; the image stays below 1024 px as the world grows. */
const FOG_CELL = 60;
const FOG_MAX_PX = 1_024;
/** Reach beyond the known sectors; past it a plain frame continues the fog. */
const FOG_PAD_SECTORS = 3;
/** Soft fog edge and how far noise frays it, in world units. */
const FOG_CLEAR = -500;
const FOG_EDGE = 1_500;
const FOG_FRAY = 1_800;

export interface FogImage {
  area: Bounds;
  /** World units per pixel. */
  cell: number;
  width: number;
  height: number;
  /** RGBA, not premultiplied. */
  data: Uint8ClampedArray<ArrayBuffer>;
}

export const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Smooth value noise in 0..1 with lattice spacing `scale` world units, one pixel row at a time. */
function noiseRows(startX: number, cell: number, width: number, scale: number, salt: number) {
  const firstColumn = Math.floor((startX + 0.5 * cell) / scale);
  const lastColumn = Math.floor((startX + (width - 0.5) * cell) / scale) + 1;
  const columns = lastColumn - firstColumn + 1;
  const row = new Float64Array(width);
  const line = new Float64Array(columns);
  return (wy: number): Float64Array => {
    const gy = wy / scale;
    const y0 = Math.floor(gy);
    const ty = smooth(gy - y0);
    for (let column = 0; column < columns; column += 1) {
      const top = hash(firstColumn + column, y0, salt);
      line[column] = top + (hash(firstColumn + column, y0 + 1, salt) - top) * ty;
    }
    for (let px = 0; px < width; px += 1) {
      const gx = (startX + (px + 0.5) * cell) / scale;
      const x0 = Math.floor(gx);
      const left = line[x0 - firstColumn] ?? 0;
      row[px] = left + ((line[x0 - firstColumn + 1] ?? 0) - left) * smooth(gx - x0);
    }
    return row;
  };
}

/** The known sectors' fog; the same sectors always give the same pixels. */
export function fogImage(map: Pick<SectorMapResponse, 'sectors' | 'sectorSize'>): FogImage {
  const { width: sectorW, height: sectorH } = map.sectorSize;
  const known = mapBounds(map);
  const area = {
    x: known.x - FOG_PAD_SECTORS * sectorW,
    y: known.y - FOG_PAD_SECTORS * sectorH,
    width: known.width + 2 * FOG_PAD_SECTORS * sectorW,
    height: known.height + 2 * FOG_PAD_SECTORS * sectorH,
  };
  const cell = Math.max(FOG_CELL, Math.max(area.width, area.height) / FOG_MAX_PX);
  const width = Math.ceil(area.width / cell);
  const height = Math.ceil(area.height / cell);
  const data = new Uint8ClampedArray(width * height * 4);

  const keyOf = (x: number, y: number) => `${x},${y}`;
  const knownSet = new Set(map.sectors.map((s) => keyOf(s.sectorX, s.sectorY)));
  /** Corners of the neighbours of the other kind; only the 3×3 around a sector can matter. */
  const borders = (sx: number, sy: number, inside: boolean) => {
    const corners: { left: number; top: number }[] = [];
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (knownSet.has(keyOf(sx + dx, sy + dy)) === inside) continue;
        corners.push({ left: (sx + dx - 0.5) * sectorW, top: (sy + dy - 0.5) * sectorH });
      }
    }
    return corners;
  };

  const noise = (scale: number, salt: number) => noiseRows(area.x, cell, width, scale, salt);
  const [frayWide, frayFine] = [noise(1_400, 11), noise(500, 12)];
  const [grainWide, grainMid, grainFine] = [noise(3_200, 21), noise(1_100, 22), noise(380, 23)];
  const fadeBand = FOG_PAD_SECTORS * sectorW * 0.5;

  for (let py = 0; py < height; py += 1) {
    const wy = area.y + (py + 0.5) * cell;
    const sy = Math.round(wy / sectorH);
    const [wide, fine] = [frayWide(wy), frayFine(wy)];
    const [grain1, grain2, grain3] = [grainWide(wy), grainMid(wy), grainFine(wy)];
    let sector = NaN;
    let inside = false;
    let corners: { left: number; top: number }[] = [];
    for (let px = 0; px < width; px += 1) {
      const wx = area.x + (px + 0.5) * cell;
      const sx = Math.round(wx / sectorW);
      if (sx !== sector) {
        sector = sx;
        inside = knownSet.has(keyOf(sx, sy));
        corners = borders(sx, sy, inside);
      }
      // Signed distance to the known area's border: negative inside, positive in the fog.
      let nearest = 2 * sectorW;
      for (const { left, top } of corners) {
        const ox = Math.max(left - wx, 0, wx - left - sectorW);
        const oy = Math.max(top - wy, 0, wy - top - sectorH);
        nearest = Math.min(nearest, Math.sqrt(ox * ox + oy * oy));
      }
      const distance = inside ? -nearest : nearest;
      // Too far inside for any fray to reach: stays transparent.
      if (distance + FOG_FRAY / 2 <= FOG_CLEAR) continue;

      const fray = (wide[px] ?? 0) * 0.65 + (fine[px] ?? 0) * 0.35;
      const fog = smoothstep(FOG_CLEAR, FOG_EDGE, distance + (fray - 0.5) * FOG_FRAY);
      // Fine nebula grain; it fades out toward the edge so the plain frame joins seamlessly.
      const grain = (grain1[px] ?? 0) * 0.5 + (grain2[px] ?? 0) * 0.3 + (grain3[px] ?? 0) * 0.2;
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
      const index = (py * width + px) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const base = (FOG_RGB[channel] ?? 0) + (NEBULA_RGB[channel] ?? 0) * nebula;
        data[index + channel] = base + ((RIM_RGB[channel] ?? 0) - base) * rim + dither;
      }
      data[index + 3] = 255 * Math.max(fog * FOG_ALPHA, rim * 0.6) + dither;
    }
  }
  return { area, cell, width, height, data };
}
