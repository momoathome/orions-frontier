import { Texture } from 'pixi.js';

let cached: Texture | null = null;

/** White radial falloff, 64 px; tint and scale it for soft glows, stars and clusters. */
export function glowTexture(): Texture {
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Texture.WHITE;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.35, 'rgba(255, 255, 255, 0.45)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  cached = Texture.from(canvas);
  return cached;
}

let disc: Texture | null = null;

/** White 128 px disc, brightest in the center with a darker rim: the star until its image exists. */
export function discTexture(): Texture {
  if (disc) return disc;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Texture.WHITE;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgb(255, 255, 255)');
  gradient.addColorStop(0.7, 'rgb(190, 190, 190)');
  gradient.addColorStop(1, 'rgb(150, 150, 150)');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(64, 64, 63, 0, Math.PI * 2);
  ctx.fill();
  disc = Texture.from(canvas);
  return disc;
}

/** Stable 0..1 noise per integer grid cell, so textures do not change when the world grows. */
export function hash(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 374_761_393) + Math.imul(y, 668_265_263) + Math.imul(salt, 2_246_822_519);
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Smooth value noise in 0..1 with lattice spacing `scale` world units. */
export function valueNoise(x: number, y: number, scale: number, salt: number): number {
  const gx = x / scale;
  const gy = y / scale;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const tx = smooth(gx - x0);
  const ty = smooth(gy - y0);
  const top = hash(x0, y0, salt) + (hash(x0 + 1, y0, salt) - hash(x0, y0, salt)) * tx;
  const bottom =
    hash(x0, y0 + 1, salt) + (hash(x0 + 1, y0 + 1, salt) - hash(x0, y0 + 1, salt)) * tx;
  return top + (bottom - top) * ty;
}
