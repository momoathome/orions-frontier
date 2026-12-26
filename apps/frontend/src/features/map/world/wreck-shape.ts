import { Container, Graphics, Sprite, type ColorSource } from 'pixi.js';
import { glowTexture } from './glow.js';
import { mapImageSprite } from './map-images.js';
import type { WreckVariant } from '@orions-frontier/shared';

export type WreckKind = 'freighter' | 'ruin' | 'megastructure';

const HULL = 0x8a8f98;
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
  [0.8, -0.16],
] as const;

function drawFreighter(
  view: Container,
  r: number,
  cargo: ColorSource | null,
  variant: WreckVariant
) {
  // The painted hull glows in the colour of its cargo.
  if (cargo !== null) {
    const glow = glowSprite(cargo, r * 4);
    glow.alpha = 0.4;
    view.addChild(glow);
  }
  view.addChild(mapImageSprite(FREIGHTER_IMAGES[variant], r * 2.3));
}

function drawRuin(view: Container, r: number, variant: WreckVariant): (now: number) => void {
  view.addChild(mapImageSprite(RUIN_IMAGES[variant], r * 2.2));
  const [x, y] = RUIN_LIGHTS[variant];
  return warningLight(view, r * x, r * y, r);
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
    const hull = mapImageSprite('ark', r * 2);
    const breach = glowSprite(tint, r * 0.5);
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
    const panels = mapImageSprite('dyson-fragment', r * 2);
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
  const innerRing = mapImageSprite('gate-inner', r * 2);
  view.addChild(glow, innerRing, mapImageSprite('gate-outer', r * 2));
  return (now) => {
    innerRing.rotation = -now * GATE_SPIN_PER_MS;
    const pulse = 0.5 + 0.5 * Math.sin(now / 1_400);
    glow.alpha = 0.4 + 0.3 * pulse;
    glow.width = glow.height = r * (2.1 + 0.3 * pulse);
  };
}

/**
 * A wreck around (0, 0) in one of three looks (`wreckVariant`). `cargo` tints the dust or
 * the glow with the primary resource; null outside scanner coverage, where only the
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
