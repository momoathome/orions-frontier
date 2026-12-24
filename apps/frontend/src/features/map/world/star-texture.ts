import { Texture } from 'pixi.js';
import type { StarClass } from '@orions-frontier/shared';
import { smoothstep } from './fog.js';
import { hash } from './glow.js';

// Stars drawn from noise instead of an image: sharp at every zoom and the same on every client.

const BODY_PX = 384;
export const CORONA_PX = 256;
/** The corona reaches this many star radii from the center. */
export const CORONA_REACH = 2.4;

type Rgb = readonly [number, number, number];

/** Rim, surface and center of the disc; the center is almost white, the rim saturated. */
const STAR_COLORS: Record<StarClass, readonly [Rgb, Rgb, Rgb]> = {
  red: [
    [96, 14, 10],
    [240, 84, 48],
    [255, 206, 160],
  ],
  orange: [
    [122, 36, 6],
    [255, 146, 56],
    [255, 232, 188],
  ],
  yellow: [
    [140, 70, 8],
    [255, 204, 92],
    [255, 250, 222],
  ],
  white: [
    [84, 104, 158],
    [214, 226, 255],
    [255, 255, 255],
  ],
  blue: [
    [26, 58, 156],
    [120, 176, 255],
    [236, 246, 255],
  ],
};

/** Smooth value noise in 0..1 with a lattice spacing of 1. */
function noise(x: number, y: number, salt: number): number {
  // Runs millions of times per star, hence no helper calls or arrays in here.
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const tx = fx * fx * (3 - 2 * fx);
  const ty = fy * fy * (3 - 2 * fy);
  const top = hash(x0, y0, salt) * (1 - tx) + hash(x0 + 1, y0, salt) * tx;
  const bottom = hash(x0, y0 + 1, salt) * (1 - tx) + hash(x0 + 1, y0 + 1, salt) * tx;
  return top * (1 - ty) + bottom * ty;
}

/** RGBA pixels of a star's disc: granulated surface, a few dark spots, darker towards the rim. */
export function starPixels(starClass: StarClass, size: number): Uint8ClampedArray<ArrayBuffer> {
  const data = new Uint8ClampedArray(size * size * 4);
  const [rim, surface, center] = STAR_COLORS[starClass];
  const salt = Object.keys(STAR_COLORS).indexOf(starClass) * 10 + 50;
  const half = size / 2;
  const radius = half - 1;
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const x = (px + 0.5 - half) / radius;
      const y = (py + 0.5 - half) / radius;
      const r = Math.hypot(x, y);
      const alpha = Math.min(1, (1 - r) * radius + 0.5);
      if (alpha <= 0) continue;
      // Seen on a sphere, the pattern narrows towards the rim.
      const bulge = r > 0 ? Math.asin(Math.min(1, r)) / r : 1;
      const sx = x * bulge;
      const sy = y * bulge;
      const flow = noise(sx * 3.5, sy * 3.5, salt) - 0.5;
      const grain =
        0.6 * noise(sx * 16 + flow * 3, sy * 16, salt + 1) +
        0.4 * noise(sx * 36, sy * 36, salt + 2);
      const spot = smoothstep(0.74, 0.96, noise(sx * 4.5 + grain, sy * 4.5 - grain, salt + 3));
      const facing = Math.sqrt(Math.max(0, 1 - r * r));
      const heat = Math.min(
        1,
        Math.max(0, 0.12 + 0.72 * facing + (grain - 0.5) * 0.5 + flow * 0.25 - spot * 0.4)
      );
      const from = heat < 0.5 ? rim : surface;
      const to = heat < 0.5 ? surface : center;
      const t = heat < 0.5 ? heat * 2 : heat * 2 - 1;
      const index = (py * size + px) * 4;
      data[index] = from[0] + (to[0] - from[0]) * t;
      data[index + 1] = from[1] + (to[1] - from[1]) * t;
      data[index + 2] = from[2] + (to[2] - from[2]) * t;
      data[index + 3] = alpha * 255;
    }
  }
  return data;
}

/** White streamers of uneven length around the disc, for tinting; the disc itself covers the middle. */
function coronaPixels(size: number): Uint8ClampedArray<ArrayBuffer> {
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  const half = size / 2;
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const x = (px + 0.5 - half) / half;
      const y = (py + 0.5 - half) / half;
      const r = Math.hypot(x, y) || 1;
      // Sampled on a circle, so the streamers close without a seam.
      const [dx, dy] = [x / r, y / r];
      const streamer =
        0.6 * noise(dx * 3 + 9, dy * 3 + 9, 71) + 0.4 * noise(dx * 9 + 20, dy * 9 + 20 + r, 72);
      const outside = Math.min(1, Math.max(0, (r * CORONA_REACH - 1) / (CORONA_REACH - 1)));
      data[(py * size + px) * 4 + 3] = 255 * (1 - outside) ** (2 + 5 * (1 - streamer));
    }
  }
  return data;
}

function textureOf(pixels: Uint8ClampedArray<ArrayBuffer>, size: number): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Texture.WHITE;
  ctx.putImageData(new ImageData(pixels, size, size), 0, 0);
  // Far out a star covers a few pixels; without mipmaps its grain would flicker there.
  return Texture.from({ resource: canvas, autoGenerateMipmaps: true });
}

const bodies = new Map<StarClass, Texture>();

/** Drawn when the first star of the class shows up. */
export function starTexture(starClass: StarClass): Texture {
  const texture = bodies.get(starClass) ?? textureOf(starPixels(starClass, BODY_PX), BODY_PX);
  bodies.set(starClass, texture);
  return texture;
}

let corona: Texture | null = null;

export const coronaTexture = (): Texture =>
  (corona ??= textureOf(coronaPixels(CORONA_PX), CORONA_PX));
