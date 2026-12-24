import { Container, Graphics, Sprite, Texture, type ColorSource } from 'pixi.js';
import { glowTexture } from './glow.js';
import { mapImageSprite } from './map-images.js';
import type { WreckVariant } from '@orions-frontier/shared';

// known-limit: every look without a painted file (`map-images.ts`) keeps a drawn stand-in; delete each
// drawing once its image lands (map-first-impression-plan, slice 4).

export type WreckKind = 'freighter' | 'ruin' | 'megastructure';

const HULL = 0x8a8f98;
const HULL_DARK = 0x5b6069;
const SOLAR = 0x3b5b8c;
const WARNING = 0xff4d4d;
const GATE_GLOW = 0x7fdcff;
/** One inner-ring turn of the gate takes about two minutes. */
const GATE_SPIN_PER_MS = (Math.PI * 2) / 120_000;
/** The Dyson fragment tumbles once in ten minutes. */
const DYSON_TUMBLE_PER_MS = (Math.PI * 2) / 600_000;

/** Size per variant: freighters scale their size class, ruins and superstructures are fixed. */
const FREIGHTER_SCALE = [1.3, 1.5, 1.1] as const;
const RUIN_RADIUS = [200, 150, 260] as const;
const SUPERSTRUCTURE_RADIUS = [460, 520, 480] as const;
export const MAX_WRECK_RADIUS = Math.max(...SUPERSTRUCTURE_RADIUS);

export const isWreck = (kind: string): kind is WreckKind =>
  kind === 'freighter' || kind === 'ruin' || kind === 'megastructure';

export const wreckRadius = (
  kind: WreckKind,
  sizeRadius: number,
  variant: WreckVariant = 0
): number => {
  if (kind === 'freighter') return sizeRadius * FREIGHTER_SCALE[variant];
  return (kind === 'ruin' ? RUIN_RADIUS : SUPERSTRUCTURE_RADIUS)[variant];
};

export interface WreckView {
  view: Container;
  /** Per-frame motion with the wall clock in ms; absent for still wrecks. */
  animate?: (now: number) => void;
}

/** Broken ring: `segments` arcs, the listed ones missing. */
function brokenRing(g: Graphics, r: number, width: number, segments: number, missing: number[]) {
  const step = (Math.PI * 2) / segments;
  for (let index = 0; index < segments; index += 1) {
    if (missing.includes(index)) continue;
    g.arc(0, 0, r, index * step + 0.06, (index + 1) * step - 0.06).stroke({
      width,
      color: HULL,
    });
  }
}

const GATE_SIZE = 512;
let gateOuter: Texture | null = null;
let gateInner: Texture | null = null;
let arkHull: Texture | null = null;
let shellPanels: Texture | null = null;

/** A 512 px texture drawn once; the image of a superstructure until its painted one exists. */
function canvasTexture(draw: (ctx: CanvasRenderingContext2D) => void): Texture {
  const element = document.createElement('canvas');
  element.width = element.height = GATE_SIZE;
  const ctx = element.getContext('2d');
  if (!ctx) return Texture.WHITE;
  draw(ctx);
  return Texture.from(element);
}

/** Vertical metal gradient between two canvas rows. */
function metalBand(ctx: CanvasRenderingContext2D, top: number, bottom: number) {
  const metal = ctx.createLinearGradient(0, top, 0, bottom);
  metal.addColorStop(0, '#33373d');
  metal.addColorStop(0.3, '#a7adb6');
  metal.addColorStop(0.55, '#7d838c');
  metal.addColorStop(1, '#2f3338');
  return metal;
}

/** Metal band from radius `inner` to `outer` (px), split into segments with the listed ones gone. */
function drawBand(
  ctx: CanvasRenderingContext2D,
  inner: number,
  outer: number,
  segments: number,
  missing: number[],
  lights: string
) {
  const c = GATE_SIZE / 2;
  const step = (Math.PI * 2) / segments;
  const metal = ctx.createRadialGradient(c, c, inner, c, c, outer);
  metal.addColorStop(0, '#3f444c');
  metal.addColorStop(0.35, '#a7adb6');
  metal.addColorStop(0.6, '#7d838c');
  metal.addColorStop(1, '#3a3e45');
  for (let index = 0; index < segments; index += 1) {
    if (missing.includes(index)) continue;
    const start = index * step + 0.03;
    const end = (index + 1) * step - 0.03;
    // A jagged tip where the neighbour broke away.
    const broken = missing.includes((index + 1) % segments);
    ctx.beginPath();
    ctx.arc(c, c, outer, start, broken ? end - 0.05 : end);
    if (broken)
      ctx.lineTo(
        c + Math.cos(end) * (inner + outer) * 0.5,
        c + Math.sin(end) * (inner + outer) * 0.5
      );
    ctx.arc(c, c, inner, end - (broken ? 0.09 : 0), start, true);
    ctx.closePath();
    ctx.fillStyle = metal;
    ctx.fill();
    // Panel seams and a running light per segment.
    ctx.strokeStyle = 'rgba(20, 22, 26, 0.8)';
    ctx.lineWidth = 1.5;
    for (let seam = 1; seam < 4; seam += 1) {
      const angle = start + ((end - start) * seam) / 4;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(angle) * inner, c + Math.sin(angle) * inner);
      ctx.lineTo(c + Math.cos(angle) * outer, c + Math.sin(angle) * outer);
      ctx.stroke();
    }
    const mid = (start + end) / 2;
    const lightRadius = (inner + outer) / 2;
    ctx.fillStyle = lights;
    ctx.beginPath();
    ctx.arc(c + Math.cos(mid) * lightRadius, c + Math.sin(mid) * lightRadius, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The gate's two rings, drawn once on a canvas: the image until the painted one exists. */
function gateTextures(): { outer: Texture; inner: Texture } {
  if (gateOuter && gateInner) return { outer: gateOuter, inner: gateInner };
  const canvas = canvasTexture;
  const c = GATE_SIZE / 2;
  gateOuter = canvas((ctx) => {
    drawBand(ctx, 206, 252, 12, [3, 4, 9], 'rgba(127, 220, 255, 0.95)');
    // Pylons reaching inward from the band.
    ctx.fillStyle = '#5b6069';
    for (let index = 0; index < 6; index += 1) {
      if (index === 1) continue;
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate((index * Math.PI) / 3 + 0.26);
      ctx.fillRect(184, -7, 26, 14);
      ctx.fillStyle = 'rgba(127, 220, 255, 0.9)';
      ctx.fillRect(184, -2, 6, 4);
      ctx.fillStyle = '#5b6069';
      ctx.restore();
    }
  });
  gateInner = canvas((ctx) => {
    drawBand(ctx, 160, 176, 24, [5, 6, 7, 18], 'rgba(255, 255, 255, 0.9)');
    // Glyph marks along the inner edge.
    ctx.strokeStyle = 'rgba(127, 220, 255, 0.55)';
    ctx.lineWidth = 2;
    for (let index = 0; index < 48; index += 1) {
      if (index % 7 === 3) continue;
      const angle = (index / 48) * Math.PI * 2;
      const length = index % 3 === 0 ? 10 : 5;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(angle) * 154, c + Math.sin(angle) * 154);
      ctx.lineTo(c + Math.cos(angle) * (154 - length), c + Math.sin(angle) * (154 - length));
      ctx.stroke();
    }
  });
  return { outer: gateOuter, inner: gateInner };
}

/** The ark's long hull, bow to the right, with a breach that bares its ribs. */
function arkTexture(): Texture {
  if (arkHull) return arkHull;
  arkHull = canvasTexture((ctx) => {
    const top = 204;
    const bottom = 308;
    ctx.fillStyle = metalBand(ctx, top, bottom);
    ctx.beginPath();
    ctx.moveTo(20, top);
    ctx.lineTo(410, top);
    ctx.lineTo(496, 256);
    ctx.lineTo(410, bottom);
    ctx.lineTo(20, bottom);
    ctx.closePath();
    ctx.fill();
    // Breach: plating torn away between x 220 and 300, ribs left standing.
    ctx.fillStyle = '#15171b';
    ctx.beginPath();
    ctx.moveTo(226, top - 2);
    for (const [x, y] of [
      [250, top + 14],
      [268, top - 2],
      [300, top + 10],
      [292, 256],
      [304, bottom - 12],
      [276, bottom + 2],
      [246, bottom - 16],
      [220, bottom + 2],
      [232, 256],
    ] as const)
      ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#6b7079';
    ctx.lineWidth = 3;
    for (let x = 232; x <= 292; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, top + 12);
      ctx.lineTo(x, bottom - 12);
      ctx.stroke();
    }
    // Plating seams, superstructure towers and the stern engines.
    ctx.strokeStyle = 'rgba(20, 22, 26, 0.8)';
    ctx.lineWidth = 1.5;
    for (let x = 60; x < 410; x += 40) {
      if (x > 216 && x < 306) continue;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
    }
    ctx.fillStyle = '#5b6069';
    for (const [x, w] of [
      [110, 46],
      [340, 30],
    ] as const)
      ctx.fillRect(x, top - 16, w, 16);
    ctx.fillRect(4, 222, 16, 20);
    ctx.fillRect(4, 270, 16, 20);
    // Rows of dim windows, a few dark.
    ctx.fillStyle = 'rgba(255, 214, 140, 0.8)';
    for (let index = 0; index < 38; index += 1) {
      const x = 30 + index * 10;
      if ((x > 216 && x < 306) || (index * 7) % 5 === 0) continue;
      ctx.fillRect(x, 226, 3, 3);
      ctx.fillRect(x, 283, 3, 3);
    }
  });
  return arkHull;
}

/** A shard of a shell around a long-dead star: hexagonal panels on a curved lattice. */
function shellTexture(): Texture {
  if (shellPanels) return shellPanels;
  shellPanels = canvasTexture((ctx) => {
    // The shell curves around a focus left of the canvas.
    const fx = -180;
    const fy = 256;
    const at = (radius: number, angle: number) =>
      [fx + Math.cos(angle) * radius, fy + Math.sin(angle) * radius] as const;
    ctx.strokeStyle = '#8a8f98';
    ctx.lineWidth = 4;
    for (const [radius, from, to] of [
      [382, -0.5, 0.34],
      [468, -0.44, 0.5],
    ] as const) {
      ctx.beginPath();
      ctx.arc(fx, fy, radius, from, to);
      ctx.stroke();
    }
    for (let row = 0; row < 3; row += 1) {
      const radius = 400 + row * 26;
      const step = 30 / radius;
      for (let index = 0; index < 34; index += 1) {
        const angle = -0.5 + index * step + (row % 2) * step * 0.5;
        // Panels are missing at random-looking spots and along the torn lower edge.
        if (angle > 0.5 || (index * 5 + row * 3) % 11 === 0 || angle > 0.46 - row * 0.06) continue;
        const [x, y] = at(radius, angle);
        ctx.beginPath();
        for (let corner = 0; corner < 6; corner += 1) {
          const a = angle + (corner * Math.PI) / 3;
          ctx.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14);
        }
        ctx.closePath();
        const panel = ctx.createLinearGradient(x - 14, y - 14, x + 14, y + 14);
        panel.addColorStop(0, '#3b5b8c');
        panel.addColorStop(1, '#1b2740');
        ctx.fillStyle = panel;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#6b7079';
        ctx.stroke();
      }
    }
  });
  return shellPanels;
}

function drawnSprite(texture: Texture, size: number): Sprite {
  const sprite = new Sprite(texture);
  sprite.anchor.set(0.5);
  sprite.width = sprite.height = size;
  return sprite;
}

/** Soft additive glow around (0, 0). */
function glowSprite(tint: ColorSource, size: number): Sprite {
  const glow = new Sprite(glowTexture());
  glow.anchor.set(0.5);
  glow.blendMode = 'add';
  glow.tint = tint;
  glow.width = glow.height = size;
  return glow;
}

/** A red warning light that flashes for 220 ms every 1.6 s. */
function warningLight(view: Container, x: number, y: number, r: number) {
  const light = new Graphics().circle(0, 0, r * 0.06).fill(WARNING);
  light.position.set(x, y);
  const halo = glowSprite(WARNING, r * 0.5);
  halo.position.set(x, y);
  view.addChild(halo, light);
  return (now: number) => {
    const on = now % 1_600 < 220;
    light.alpha = on ? 1 : 0.2;
    halo.alpha = on ? 0.9 : 0;
  };
}

const FREIGHTER_IMAGES = ['freighter-container', 'freighter-tanker', 'freighter-bulk'] as const;
const RUIN_IMAGES = ['ruin-ring', 'ruin-outpost', 'ruin-habitat'] as const;
/** Where each ruin's warning light flashes, in radii. */
const RUIN_LIGHTS = [
  [0.44, -0.44],
  [-0.2, 0.2],
  [0.8, -0.24],
] as const;

function drawFreighter(
  view: Container,
  r: number,
  cargo: ColorSource | null,
  variant: WreckVariant
) {
  const image = mapImageSprite(FREIGHTER_IMAGES[variant], r * 2.3);
  if (image) {
    // The drawn holds carry the cargo colour; a painted hull glows in it instead.
    if (cargo !== null) {
      const glow = glowSprite(cargo, r * 4);
      glow.alpha = 0.4;
      view.addChild(glow);
    }
    view.addChild(image);
    return;
  }
  const g = new Graphics();
  const hold = cargo ?? HULL_DARK;
  if (variant === 1) {
    // Tanker: a spine of spherical tanks, the last one burst open.
    g.rect(-r, -r * 0.07, r * 1.9, r * 0.14).fill(HULL_DARK);
    g.rect(-r * 1.15, -r * 0.2, r * 0.22, r * 0.4).fill(HULL);
    for (const x of [-0.55, -0.05])
      g.circle(r * x, 0, r * 0.24)
        .fill(HULL)
        .stroke({ width: r * 0.05, color: hold });
    g.arc(r * 0.45, 0, r * 0.24, 0.9, Math.PI * 2 - 0.4).stroke({ width: r * 0.08, color: HULL });
    view.addChild(g);
    return;
  }
  if (variant === 2) {
    // Bulk carrier: a blunt hull with open holds, cracked across the middle.
    g.poly([-r, -r * 0.3, r * 0.7, -r * 0.3, r, 0, r * 0.7, r * 0.3, -r, r * 0.3]).fill(HULL);
    for (const x of [-0.6, -0.15, 0.3]) g.rect(r * x, -r * 0.2, r * 0.34, r * 0.4).fill(HULL_DARK);
    for (const x of [-0.43, 0.47]) g.circle(r * x, 0, r * 0.12).fill(hold);
    g.rect(-r * 0.95, -r * 0.22, r * 0.25, r * 0.44).fill(HULL_DARK);
    g.poly([
      r * 0.1,
      -r * 0.32,
      r * 0.04,
      -r * 0.05,
      r * 0.14,
      r * 0.05,
      r * 0.06,
      r * 0.32,
    ]).stroke({
      width: r * 0.05,
      color: 0x15171b,
    });
    view.addChild(g);
    return;
  }
  // Container hauler: hull broken in two, the rear half drifting off at an angle.
  g.rect(-r, -r * 0.22, r * 1.2, r * 0.44).fill(HULL);
  g.rect(-r * 1.15, -r * 0.14, r * 0.15, r * 0.28).fill(HULL_DARK);
  for (const x of [-0.8, -0.45, -0.1]) {
    g.rect(r * x, -r * 0.36, r * 0.28, r * 0.14).fill(hold);
    g.rect(r * x, r * 0.22, r * 0.28, r * 0.14).fill(hold);
  }
  const rear = new Graphics().rect(0, -r * 0.2, r * 0.7, r * 0.4).fill(HULL);
  rear.position.set(r * 0.35, r * 0.05);
  rear.rotation = 0.35;
  view.addChild(g, rear);
}

function drawRuin(view: Container, r: number, variant: WreckVariant): (now: number) => void {
  view.addChild(mapImageSprite(RUIN_IMAGES[variant], r * 2.2) ?? drawnRuin(r, variant));
  const [x, y] = RUIN_LIGHTS[variant];
  return warningLight(view, r * x, r * y, r);
}

function drawnRuin(r: number, variant: WreckVariant): Graphics {
  const g = new Graphics();
  if (variant === 1) {
    // Cross-shaped outpost: four module arms round a hub, one torn off and drifting away.
    for (const angle of [0, Math.PI / 2, Math.PI]) {
      const [cx, cy] = [Math.cos(angle), Math.sin(angle)];
      g.poly([
        -cy * r * 0.07,
        cx * r * 0.07,
        cx * r * 0.85 - cy * r * 0.07,
        cy * r * 0.85 + cx * r * 0.07,
        cx * r * 0.85 + cy * r * 0.07,
        cy * r * 0.85 - cx * r * 0.07,
        cy * r * 0.07,
        -cx * r * 0.07,
      ]).fill(HULL);
      g.circle(cx * r * 0.5, cy * r * 0.5, r * 0.16).fill(HULL_DARK);
      g.rect(cx * r * 0.9 - r * 0.2, cy * r * 0.9 - r * 0.2, r * 0.4, r * 0.4).fill(SOLAR);
    }
    g.circle(0, 0, r * 0.26).fill(HULL_DARK);
    const lost = new Graphics().rect(-r * 0.07, 0, r * 0.14, r * 0.5).fill(HULL);
    lost.circle(0, r * 0.25, r * 0.16).fill(HULL_DARK);
    lost.position.set(r * 0.25, -r * 0.75);
    lost.rotation = 0.8;
    g.addChild(lost);
    return g;
  }
  if (variant === 2) {
    // Spindle habitat: a long cylinder with two habitat rings, one ring snapped in half.
    g.rect(-r * 0.95, -r * 0.16, r * 1.9, r * 0.32).fill(HULL);
    for (let x = -0.8; x < 0.95; x += 0.2)
      g.rect(r * x, -r * 0.16, r * 0.02, r * 0.32).fill(HULL_DARK);
    g.rect(-r * 0.45, -r * 0.55, r * 0.09, r * 1.1).fill(HULL_DARK);
    g.rect(r * 0.3, -r * 0.55, r * 0.09, r * 0.45).fill(HULL_DARK);
    g.rect(r * 0.3, r * 0.24, r * 0.09, r * 0.2).fill(HULL_DARK);
    g.rect(-r * 1.15, -r * 0.4, r * 0.2, r * 0.8).fill(SOLAR);
    return g;
  }
  // Ring station: two broken rings, a module and solar wings.
  brokenRing(g, r * 0.62, r * 0.12, 6, [2]);
  brokenRing(g, r * 0.4, r * 0.05, 8, [5, 6]);
  g.rect(-r * 1.1, -r * 0.16, r * 0.44, r * 0.32).fill(SOLAR);
  g.rect(r * 0.7, -r * 0.16, r * 0.3, r * 0.32).fill(SOLAR);
  g.rect(-r * 0.2, -r * 0.9, r * 0.4, r * 0.25).fill(HULL_DARK);
  g.circle(0, 0, r * 0.2).fill(HULL_DARK);
  return g;
}

function drawSuperstructure(
  view: Container,
  r: number,
  cargo: ColorSource | null,
  variant: WreckVariant
): (now: number) => void {
  const tint = cargo ?? GATE_GLOW;
  if (variant === 1) {
    // Derelict ark: the hull, a glow in its breach and a light running bow to stern.
    const scale = (r * 2) / 476;
    const hull = mapImageSprite('ark', r * 2) ?? drawnSprite(arkTexture(), GATE_SIZE * scale);
    const breach = glowSprite(tint, r * 0.5);
    breach.position.set(4 * scale, 0);
    const runner = glowSprite(0xffffff, r * 0.12);
    view.addChild(hull, breach, runner);
    return (now) => {
      const t = (now % 6_000) / 6_000;
      runner.position.set(-r + t * r * 2, 0);
      runner.alpha = Math.sin(t * Math.PI) * 0.9;
      breach.alpha = 0.45 + 0.25 * Math.sin(now / 1_800);
    };
  }
  if (variant === 2) {
    // Dyson fragment: the panel shard tumbles slowly, its concave side lit by a fading glow.
    const shard = new Container();
    const panels = mapImageSprite('dyson-fragment', r * 2) ?? drawnSprite(shellTexture(), r * 2);
    const glow = glowSprite(tint, r * 1.4);
    glow.position.set(-r * 0.3, 0);
    shard.addChild(glow, panels);
    shard.pivot.set(r * 0.25, 0);
    view.addChild(shard);
    return (now) => {
      shard.rotation = now * DYSON_TUMBLE_PER_MS;
      glow.alpha = 0.3 + 0.2 * Math.sin(now / 2_200);
    };
  }
  // Ancient gate: a vast broken ring, a slowly turning inner ring and a pulsing glow in its eye.
  const glow = glowSprite(tint, r * 2.1);
  const ring = (part: 'outer' | 'inner') =>
    mapImageSprite(`gate-${part}`, r * 2) ??
    drawnSprite(gateTextures()[part], (r * GATE_SIZE) / 252);
  const innerRing = ring('inner');
  view.addChild(glow, innerRing, ring('outer'));
  return (now) => {
    innerRing.rotation = -now * GATE_SPIN_PER_MS;
    const pulse = 0.5 + 0.5 * Math.sin(now / 1_400);
    glow.alpha = 0.4 + 0.3 * pulse;
    glow.width = glow.height = r * (2.1 + 0.3 * pulse);
  };
}

/**
 * A wreck around (0, 0) in one of three looks (`wreckVariant`). `cargo` tints the holds, the
 * dust or the glow with the primary resource; null outside scanner coverage, where only the
 * shape is known.
 */
export function drawWreck(
  kind: WreckKind,
  r: number,
  cargo: ColorSource | null,
  variant: WreckVariant = 0
): WreckView {
  const view = new Container();
  if (kind === 'freighter') {
    drawFreighter(view, r, cargo, variant);
    return { view };
  }
  if (kind === 'ruin') {
    // A dust veil over the cleared surroundings under the station.
    const dust = new Sprite(glowTexture());
    dust.anchor.set(0.5);
    dust.width = dust.height = r * 5.5;
    dust.alpha = 0.32;
    dust.tint = cargo ?? HULL;
    view.addChild(dust);
    return { view, animate: drawRuin(view, r, variant) };
  }
  return { view, animate: drawSuperstructure(view, r, cargo, variant) };
}
