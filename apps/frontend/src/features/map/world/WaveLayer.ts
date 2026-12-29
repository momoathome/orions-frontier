import { Container, Graphics, Sprite } from 'pixi.js';
import { glowTexture } from './glow.js';

/** A ring of light that runs outward once: a sector opens up, a colony is founded. */
export interface Wave {
  x: number;
  y: number;
  /** Final radius in world units. */
  reach: number;
  color: number;
  /** How long it runs, in milliseconds. */
  ms: number;
}

/** Zoomed far out a wave still grows to at least this many screen pixels. */
const MIN_REACH_PX = 60;
/** The second ring follows the first after this share of the time. */
const ECHO_DELAY = 0.18;

export const easeOut = (t: number) => 1 - (1 - t) ** 3;

export class WaveLayer {
  readonly container = new Container();
  private rings = new Graphics();
  /** `shownAt` is set on the first frame, so a wave that comes up in a hidden tab waits for it. */
  private waves: { wave: Wave; flash: Sprite; shownAt: number | null }[] = [];

  constructor() {
    this.container.addChild(this.rings);
  }

  get playing(): boolean {
    return this.waves.length > 0;
  }

  add(wave: Wave): void {
    const flash = new Sprite(glowTexture());
    flash.anchor.set(0.5);
    flash.position.set(wave.x, wave.y);
    flash.tint = wave.color;
    flash.blendMode = 'add';
    flash.alpha = 0;
    this.container.addChild(flash);
    this.waves.push({ wave, flash, shownAt: null });
  }

  redraw(now: number, zoom: number): void {
    if (!this.playing) return;
    const g = this.rings.clear();
    this.waves = this.waves.filter((entry) => {
      const { wave, flash } = entry;
      entry.shownAt ??= now;
      const t = (now - entry.shownAt) / wave.ms;
      if (t >= 1) {
        flash.destroy();
        return false;
      }
      const reach = Math.max(wave.reach, MIN_REACH_PX / zoom);
      flash.width = flash.height = reach * 2 * (0.3 + 0.7 * easeOut(t));
      flash.alpha = 0.55 * (1 - t) ** 2;
      for (const [delay, strength] of [
        [0, 0.9],
        [ECHO_DELAY, 0.4],
      ] as const) {
        const run = (t - delay) / (1 - delay);
        if (run <= 0) continue;
        g.circle(wave.x, wave.y, reach * easeOut(run));
        g.stroke({
          color: wave.color,
          alpha: strength * (1 - run),
          width: (1.5 + 2.5 * (1 - run)) / zoom,
        });
      }
      return true;
    });
  }
}
