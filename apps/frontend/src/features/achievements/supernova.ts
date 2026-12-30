import type { MedalPalette } from './medals.js';

// The celebration of an unlock: light falls into one point, a breath of silence, then the medal
// bursts out of the explosion towards the player and settles. All times are seconds.

/** The words stand and a click no longer skips but closes. */
export const SETTLED_AT = 2.5;
/** So long the settled medal stands before the next one of a series starts. */
export const REST_SECONDS = 3;
const EXPLODES_AT = 1.45;
const REST_SCALE = 0.46;
const TAU = Math.PI * 2;

export interface CelebrationElements {
  back: HTMLCanvasElement;
  front: HTMLCanvasElement;
  medal: HTMLElement;
  /** Child of `medal` that turns. */
  spinner: HTMLElement;
  dim: HTMLElement;
  flash: HTMLElement;
  words: HTMLElement;
}

export interface CelebrationLook {
  palette: MedalPalette;
  /** 1 to 5: more particles and light. */
  intensity: number;
  /** Only fades: no flight, flash or shake. */
  reducedMotion: boolean;
}

interface Particle {
  x: number;
  y: number;
  /** Shrinks towards the player, so particles fly past the camera. */
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  radius: number;
  color: string;
}
interface InfallingLight {
  angle: number;
  distance: number;
  delay: number;
  radius: number;
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const between = (t: number, from: number, to: number) => clamp((t - from) / (to - from));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const random = (from: number, to: number) => from + Math.random() * (to - from);
const outExpo = (x: number) => (x >= 1 ? 1 : 1 - 2 ** (-10 * x));
const outBack = (x: number) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
const spinDown = (t: number, from: number, to: number, degrees: number) =>
  (1 - outExpo(between(t, from, to))) * degrees;

/** From a dot to larger than the screen, then back to rest. */
export function medalScale(t: number): number {
  const start = EXPLODES_AT + 0.02;
  if (t < start) return 0;
  return t < start + 0.42
    ? mix(0.01, 1.42, outExpo(between(t, start, start + 0.42)))
    : mix(1.42, REST_SCALE, outBack(between(t, start + 0.42, start + 1)));
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const found = canvas.getContext('2d');
  if (!found) throw new Error('No 2D canvas');
  return found;
}

export interface CelebrationPlayer {
  /** Jumps to the settled medal; false when it already stands. */
  skip: () => boolean;
  stop: () => void;
}

export function playCelebration(
  elements: CelebrationElements,
  { palette, intensity, reducedMotion }: CelebrationLook,
  onRested: () => void
): CelebrationPlayer {
  const { medal, spinner, dim, flash, words } = elements;
  const back = context(elements.back);
  const front = context(elements.front);
  const { color, light } = palette;
  let [width, height, size, centerX, centerY] = [0, 0, 0, 0, 0];

  const resize = () => {
    const density = Math.min(window.devicePixelRatio || 1, 1.5);
    [width, height] = [elements.back.clientWidth, elements.back.clientHeight];
    [centerX, centerY, size] = [width / 2, height * 0.42, Math.min(width, height) * 0.98];
    for (const target of [back, front]) {
      target.canvas.width = width * density;
      target.canvas.height = height * density;
      target.setTransform(density, 0, 0, density, 0, 0);
    }
    medal.style.width = medal.style.height = `${size}px`;
    medal.style.margin = `${-size / 2}px 0 0 ${-size / 2}px`;
  };
  const observer = new ResizeObserver(resize);
  observer.observe(elements.back);
  resize();

  // Glows are drawn once and then only copied; a gradient per particle would be far too slow.
  const sprites = new Map<string, HTMLCanvasElement>();
  const sprite = (tint: string) => {
    const known = sprites.get(tint);
    if (known) return known;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const pen = context(canvas);
    const gradient = pen.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, '#fff');
    gradient.addColorStop(0.18, tint);
    gradient.addColorStop(0.5, `${tint}44`);
    gradient.addColorStop(1, `${tint}00`);
    pen.fillStyle = gradient;
    pen.fillRect(0, 0, 128, 128);
    sprites.set(tint, canvas);
    return canvas;
  };
  const glow = (
    pen: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    tint: string,
    alpha: number
  ) => {
    if (alpha <= 0 || radius <= 0) return;
    pen.globalAlpha = clamp(alpha);
    pen.drawImage(sprite(tint), x - radius, y - radius, radius * 2, radius * 2);
    pen.globalAlpha = 1;
  };
  const ring = (radius: number, line: number, tint: string, alpha: number) => {
    if (alpha <= 0 || radius <= 0) return;
    back.beginPath();
    back.arc(centerX, centerY, radius, 0, TAU);
    for (const [spread, strength, stroke] of [
      [3.2, 0.2, tint],
      [1, 1, '#fff'],
    ] as const) {
      back.globalAlpha = clamp(alpha * strength);
      back.strokeStyle = stroke;
      back.lineWidth = Math.max(0.5, line * spread);
      back.stroke();
    }
    back.globalAlpha = 1;
  };
  const rays = (t: number, count: number, length: number, alpha: number) => {
    if (alpha <= 0) return;
    const gradient = back.createRadialGradient(
      centerX,
      centerY,
      size * 0.08,
      centerX,
      centerY,
      length
    );
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, `${color}00`);
    back.fillStyle = gradient;
    back.globalAlpha = clamp(alpha);
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * TAU + t * 0.12 * (i % 2 ? 1 : -0.7);
      const half = 0.05 + 0.05 * Math.sin(i * 2.4 + t);
      back.beginPath();
      back.moveTo(centerX, centerY);
      for (const edge of [angle - half, angle + half]) {
        back.lineTo(centerX + Math.cos(edge) * length, centerY + Math.sin(edge) * length);
      }
      back.fill();
    }
    back.globalAlpha = 1;
  };

  const infall: InfallingLight[] = Array.from({ length: 150 + 60 * intensity }, () => ({
    angle: random(0, TAU),
    distance: random(0.35, 1.1) * Math.max(width, height) * 0.7,
    delay: random(0, 0.45),
    radius: random(2, 6),
  }));
  let particles: Particle[] = [];
  let [time, last, flashing, shaking] = [reducedMotion ? SETTLED_AT : 0, 0, 0, 0];
  let exploded = reducedMotion;

  const explode = () => {
    exploded = true;
    flashing = 1;
    shaking = 16;
    const reach = size * 1.7;
    for (let i = 0; i < 130 + 90 * intensity; i += 1) {
      const angle = random(0, TAU);
      const speed = reach * random(0.3, 1);
      const spread = Math.random() ** 0.6;
      particles.push({
        x: 0,
        y: 0,
        z: 1,
        vx: Math.cos(angle) * speed * spread,
        vy: Math.sin(angle) * speed * spread,
        vz: (-random(-0.1, 1) * speed) / reach,
        age: 0,
        life: random(0.7, 2.6),
        radius: random(2.4, 7.2),
        color: Math.random() < 0.35 ? light : color,
      });
    }
  };

  const drawInfall = (t: number) => {
    if (t < 1.2) {
      for (const spark of infall) {
        const done = between(t, spark.delay, 1.12);
        const pulled = done ** 3;
        const distance = spark.distance * (1 - pulled);
        const angle = spark.angle + pulled * 3;
        glow(
          front,
          centerX + Math.cos(angle) * distance,
          centerY + Math.sin(angle) * distance,
          spark.radius * (2 - done),
          spark.radius < 4 ? light : color,
          done < 1 ? done * 4 : 0
        );
      }
    }
    if (t < EXPLODES_AT) {
      const core =
        t < 1.12 ? 0.12 + 0.16 * Math.sin(t * 2.8) : mix(0.16, 0.02, between(t, 1.12, 1.3));
      glow(back, centerX, centerY, size * core * 2, color, t * 2);
      glow(front, centerX, centerY, size * core * 0.7, '#ffffff', t * 2);
    }
  };
  const drawExplosion = (t: number) => {
    if (t < EXPLODES_AT) return;
    if (!exploded) explode();
    const fade = 1 - between(t, 1.7, 3.4) * 0.75;
    glow(back, centerX, centerY, size * (0.6 + 1.1 * outExpo(between(t, 1.45, 2.3))), color, fade);
    ring(
      size * 2.4 * outExpo(between(t, 1.45, 2.7)),
      size * 0.035,
      color,
      1 - between(t, 1.45, 2.4)
    );
    ring(size * 1.7 * outExpo(between(t, 1.6, 3)), size * 0.012, light, 1 - between(t, 1.6, 2.8));
  };
  const drawParticles = (passed: number) => {
    for (const p of particles) {
      p.age += passed;
      if (p.age >= p.life) continue;
      const drag = 0.12 ** (passed * 0.55);
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * passed;
      p.y += p.vy * passed;
      p.z = Math.max(0.08, p.z + p.vz * passed);
      const near = 1 / p.z;
      const alpha = (1 - p.age / p.life) * Math.min(1, p.z * 5);
      glow(
        front,
        centerX + p.x * near,
        centerY + p.y * near,
        p.radius * near * 1.6,
        p.color,
        alpha
      );
    }
    particles = particles.filter((p) => p.age < p.life);
  };
  const riseEmber = () => {
    particles.push({
      x: random(-0.3, 0.3) * size,
      y: random(-0.1, 0.3) * size,
      z: 1,
      vx: 0,
      vy: -random(15, 60),
      vz: -0.05,
      age: 0,
      life: 2,
      radius: random(1, 3),
      color: light,
    });
  };

  const placeMedal = (t: number, settled: number) => {
    const scale = reducedMotion ? REST_SCALE : medalScale(t);
    const sway = reducedMotion ? 0 : settled * Math.sin((t - SETTLED_AT) * 1.1) * 13;
    const tilt = reducedMotion ? 0 : spinDown(t, 1.47, 2.5, -80);
    const turn = reducedMotion ? 0 : spinDown(t, 1.47, 2.6, 180);
    const heat = reducedMotion ? 0 : 1 - between(t, 1.5, 2.3);
    medal.style.opacity = scale > 0 ? '1' : '0';
    spinner.style.transform = `scale(${Math.max(scale, 0.001)}) rotateX(${tilt}deg) rotateY(${turn + sway}deg)`;
    spinner.style.filter =
      heat > 0.01 ? `brightness(${1 + heat * 5}) saturate(${1 - heat * 0.6})` : 'none';
  };

  let frame = 0;
  let rested = false;
  const draw = (now: number) => {
    const passed = last ? Math.min(0.05, (now - last) / 1_000) : 0;
    last = now;
    time += passed;
    const t = time;
    // On the clock of the effect, which stands still while the tab is hidden.
    if (!rested && t >= SETTLED_AT + REST_SECONDS) {
      rested = true;
      onRested();
    }
    for (const pen of [back, front]) {
      pen.globalCompositeOperation = 'source-over';
      pen.clearRect(0, 0, width, height);
      pen.globalCompositeOperation = 'lighter';
    }
    const settled = between(t, SETTLED_AT - 0.3, SETTLED_AT + 0.6);
    if (!reducedMotion) {
      drawInfall(t);
      drawExplosion(t);
    }
    if (settled > 0) {
      const still = reducedMotion ? 0 : t;
      rays(
        still,
        10 + intensity * 2,
        size * (0.55 + 0.09 * intensity),
        settled * (0.16 + 0.07 * intensity)
      );
      const pulse = reducedMotion ? 0 : 0.08 * Math.sin(t * 2);
      glow(back, centerX, centerY, size * 0.5, color, settled * (0.5 + pulse));
    }
    if (!reducedMotion) {
      drawParticles(passed);
      if (settled > 0 && Math.random() < 0.06 * intensity && particles.length < 60) riseEmber();
    }
    placeMedal(t, settled);

    shaking *= 0.02 ** passed;
    const shake = `${random(-1, 1) * shaking}px ${random(-1, 1) * shaking}px`;
    for (const element of [elements.back, elements.front, medal]) element.style.translate = shake;
    flashing = flashing < 0.01 ? 0 : flashing * 0.012 ** passed;
    flash.style.opacity = String(flashing);
    dim.style.opacity = String(reducedMotion ? 1 : clamp(t * 2.5));
    const shown = reducedMotion ? 1 : between(t, SETTLED_AT - 0.25, SETTLED_AT + 0.25);
    words.style.opacity = String(shown);
    words.style.translate = `0 ${(1 - outExpo(shown)) * 26}px`;
    // Invisible buttons take no click, and the keyboard cannot reach them.
    words.style.visibility = shown > 0 ? 'visible' : 'hidden';
    frame = requestAnimationFrame(draw);
  };
  draw(0);

  return {
    skip: () => {
      if (time >= SETTLED_AT) return false;
      time = SETTLED_AT;
      exploded = true;
      particles = [];
      flashing = shaking = 0;
      return true;
    },
    stop: () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    },
  };
}
