import { BlurFilter, Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { wreckSeed, wreckVariant, type VisibleAsteroid } from '@orions-frontier/shared';
import {
  CHUNK_SIZE,
  ASTEROID_SIZE_RADIUS,
  ASTEROID_DEFAULT_RADIUS,
  UNSCANNED_ASTEROID_TINT,
} from './constants.js';
import { resourceColor } from '../../../shared/lib/resources.js';
import { chunkKey } from './ChunkStreamer.js';
import { glowTexture } from './glow.js';
import { drawWreck, isWreck, MAX_WRECK_RADIUS, wreckRadius } from './wreck-shape.js';
import type { ChunkKey } from './ChunkStreamer.js';

// AsteroidLayer
// Manages one cullable PixiJS Container per loaded chunk. Unscanned asteroids of every
// chunk share one softly blurred root, so the blur is a single filter pass per frame.

/** Below this zoom asteroids are a few pixels wide and the blur pass buys nothing. */
const BLUR_MIN_ZOOM = 0.25;
/** Shapes reach past their chunk edge by up to the largest drawn radius (the ancient gate). */
const CULL_PADDING = MAX_WRECK_RADIUS * 1.2;
/** Zoomed out, asteroids fade into soft field glows between these zooms. */
const CLUSTER_ZOOM = 0.08;
const DETAIL_ZOOM = 0.16;
/** World diameter of one asteroid's glow; overlapping glows form a field. */
const CLUSTER_GLOW_SIZE = 1_300;
const SCANNED_GLOW_ALPHA = 0.14;
const UNSCANNED_GLOW_ALPHA = 0.025;
/** Largest hit radius, so a large target in a neighbouring chunk still counts. */
const MAX_ASTEROID_RADIUS = Math.max(MAX_WRECK_RADIUS, ...Object.values(ASTEROID_SIZE_RADIUS));
/** The gate shows from afar: its overview glow is wider and brighter than a rock's. */
const GATE_GLOW_SCALE = 3;
const GATE_GLOW_ALPHA = 0.4;
/** Lifts scanned rock off the dark background, in its resource's colour. */
const SCANNED_HALO_SCALE = 4.5;
const SCANNED_HALO_ALPHA = 0.28;
/** A massive asteroid stands alone: a halo up close and a brighter glow in the overview. */
const MASSIVE_HALO_SCALE = 6;
const MASSIVE_HALO_ALPHA = 0.22;
const MASSIVE_GLOW_SCALE = 1.8;
const MASSIVE_GLOW_ALPHA = 0.3;

export interface AsteroidHit {
  id: string;
  x: number;
  y: number;
  r: number;
}

/** Hit and ring radius; size and kind are visible from afar, only the composition needs the scanner. */
export const asteroidRadius = (
  size: string,
  kind = 'asteroid',
  at: { x: number; y: number } = { x: 0, y: 0 }
): number => {
  const sizeRadius = ASTEROID_SIZE_RADIUS[size] ?? ASTEROID_DEFAULT_RADIUS;
  return isWreck(kind) ? wreckRadius(kind, sizeRadius, wreckVariant(at)) : sizeRadius;
};

/** The server leaves debris at most this far from the station (`RINGS` in its debris.ts). */
const DEBRIS_REACH = 610;

export class AsteroidLayer {
  /** Root container — add this to the world container */
  readonly container = new Container();

  private scannedRoot = new Container();
  private unscannedRoot = new Container();
  private clusterRoot = new Container();
  private chunkContainers = new Map<ChunkKey, Container[]>();
  /** Moving parts of the chunk's wrecks: the gate's ring and glow, the ruin's warning light. */
  private chunkAnimations = new Map<ChunkKey, ((now: number) => void)[]>();

  // Hit-test data: per-chunk list and flat id→position map
  private chunkAsteroidData = new Map<ChunkKey, AsteroidHit[]>();
  private asteroidById = new Map<string, AsteroidHit>();

  /** Every part drawn for a debris field: rock, halo and the field glow. */
  private debris = new Map<string, { x: number; y: number; createdAt: number; parts: Sprite[] }>();

  /** Shared by every chunk: unscanned asteroids render as grey, slightly soft rock. */
  private unscannedBlur = new BlurFilter({ strength: 1 });

  /** Asteroid textures (index 0–5 → asteroid1.webp–asteroid6.webp) */
  private textures: Texture[] = [];
  /** The painted debris cloud; null when it failed to load, then debris shows as plain rock. */
  private debrisTexture: Texture | null = null;

  constructor() {
    this.unscannedRoot.filters = [this.unscannedBlur];
    this.clusterRoot.alpha = 0;
    this.clusterRoot.visible = false;
    this.container.addChild(this.clusterRoot, this.unscannedRoot, this.scannedRoot);
  }

  setTextures(textures: Texture[], debris: Texture | null) {
    this.textures = textures;
    this.debrisTexture = debris;
  }

  /** Hides debris left around these stations since then; older fields there stay in sight. */
  setHeldDebris(points: { x: number; y: number; since: number }[]) {
    for (const { x, y, createdAt, parts } of this.debris.values()) {
      const held = points.some(
        (point) => Math.hypot(point.x - x, point.y - y) <= DEBRIS_REACH && createdAt >= point.since
      );
      for (const part of parts) part.visible = !held;
    }
  }

  /** Drops the blur pass and fades single asteroids into field glows while zoomed out; call each frame. */
  setZoom(zoom: number) {
    const detail = Math.min(1, Math.max(0, (zoom - CLUSTER_ZOOM) / (DETAIL_ZOOM - CLUSTER_ZOOM)));
    this.scannedRoot.alpha = this.unscannedRoot.alpha = 0.15 + 0.85 * detail;
    this.clusterRoot.alpha = 1 - detail;
    this.clusterRoot.visible = detail < 1;
    const blur = zoom >= BLUR_MIN_ZOOM;
    if (blur !== this.unscannedRoot.filters.length > 0) {
      this.unscannedRoot.filters = blur ? [this.unscannedBlur] : [];
    }
  }

  /** Moves the wrecks' animated parts; call each frame with the wall clock in ms. */
  animate(now: number) {
    for (const animations of this.chunkAnimations.values()) {
      for (const animate of animations) animate(now);
    }
  }

  addChunk(key: ChunkKey, asteroids: VisibleAsteroid[]) {
    this.removeChunk(key); // idempotent

    const [cx = 0, cy = 0] = key.split(':').map(Number);
    const cullArea = new Rectangle(
      cx * CHUNK_SIZE - CULL_PADDING,
      cy * CHUNK_SIZE - CULL_PADDING,
      CHUNK_SIZE + 2 * CULL_PADDING,
      CHUNK_SIZE + 2 * CULL_PADDING
    );
    const [chunkContainer, unscannedContainer, clusterContainer] = [
      new Container(),
      new Container(),
      new Container(),
    ];
    for (const part of [chunkContainer, unscannedContainer]) {
      part.label = `chunk-${key}`;
      part.cullable = true;
      part.cullableChildren = false;
      part.cullArea = cullArea;
    }
    clusterContainer.cullable = true;
    clusterContainer.cullArea = new Rectangle(
      cx * CHUNK_SIZE - CLUSTER_GLOW_SIZE,
      cy * CHUNK_SIZE - CLUSTER_GLOW_SIZE,
      CHUNK_SIZE + 2 * CLUSTER_GLOW_SIZE,
      CHUNK_SIZE + 2 * CLUSTER_GLOW_SIZE
    );

    const animations: ((now: number) => void)[] = [];
    for (const a of asteroids) {
      const glow = new Sprite(glowTexture());
      glow.anchor.set(0.5);
      glow.position.set(a.x, a.y);
      glow.width = glow.height = CLUSTER_GLOW_SIZE;
      glow.blendMode = 'add';
      // Known resources carry the field colour; unscanned rock only hints at density.
      const known = a.scanned && a.primaryResourceKey;
      glow.alpha = known ? SCANNED_GLOW_ALPHA : UNSCANNED_GLOW_ALPHA;
      glow.tint = known ? resourceColor(a.primaryResourceKey) : UNSCANNED_ASTEROID_TINT;
      if (a.kind === 'megastructure') {
        glow.width = glow.height = CLUSTER_GLOW_SIZE * GATE_GLOW_SCALE;
        glow.alpha = GATE_GLOW_ALPHA;
      } else if (a.size === 'massive') {
        glow.width = glow.height = CLUSTER_GLOW_SIZE * MASSIVE_GLOW_SCALE;
        glow.alpha = MASSIVE_GLOW_ALPHA;
      }
      clusterContainer.addChild(glow);

      // Wrecks keep their outline outside coverage; the cargo colour needs the scanner.
      if (isWreck(a.kind)) {
        const { view: shape, animate } = drawWreck(
          a.kind,
          asteroidRadius(a.size, a.kind, a),
          a.scanned && a.primaryResourceKey ? resourceColor(a.primaryResourceKey) : null,
          wreckVariant(a)
        );
        shape.position.set(a.x, a.y);
        shape.rotation = (((wreckSeed(a) >>> 8) % 4096) / 4096) * Math.PI * 2;
        shape.alpha = a.scanned ? 0.6 + 0.4 * (a.remainingFraction ?? 1) : 0.7;
        chunkContainer.addChild(shape);
        if (animate) animations.push(animate);
        continue;
      }

      const debrisTexture = a.kind === 'debris' ? this.debrisTexture : null;
      const sprite = new Sprite(debrisTexture ?? this._textureFor(a.id));
      sprite.anchor.set(0.5, 0.5);
      sprite.position.set(a.x, a.y);

      const parts = [sprite, glow];
      if (a.kind === 'debris' && a.createdAt) {
        this.debris.set(a.id, {
          x: a.x,
          y: a.y,
          createdAt: new Date(a.createdAt).getTime(),
          parts,
        });
      }

      const r = asteroidRadius(a.size);
      if (a.size === 'massive' || known) {
        const massive = a.size === 'massive';
        const halo = new Sprite(glowTexture());
        halo.anchor.set(0.5);
        halo.position.set(a.x, a.y);
        halo.width = halo.height = r * (massive ? MASSIVE_HALO_SCALE : SCANNED_HALO_SCALE);
        // Normal blending keeps rocks and halos in one draw call.
        halo.alpha = massive ? MASSIVE_HALO_ALPHA : SCANNED_HALO_ALPHA;
        halo.tint = known ? resourceColor(a.primaryResourceKey) : UNSCANNED_ASTEROID_TINT;
        (a.scanned ? chunkContainer : unscannedContainer).addChild(halo);
        parts.push(halo);
      }
      if (!a.scanned) {
        sprite.width = r * 2.4;
        sprite.height = r * 2.4;
        sprite.alpha = 0.85;
        sprite.tint = UNSCANNED_ASTEROID_TINT;
        unscannedContainer.addChild(sprite);
        continue;
      }

      const remaining = a.remainingFraction ?? 1;
      // diameter = 2 * r, with a slight visual margin; mined-out asteroids shrink and fade
      const size = r * 2.4 * (0.45 + 0.55 * remaining);
      sprite.width = size;
      sprite.height = size;
      sprite.alpha = 0.55 + 0.45 * remaining;

      // Same resource palette as the HUD, so map and panels read alike.
      if (a.kind !== 'debris' && a.primaryResourceKey)
        sprite.tint = resourceColor(a.primaryResourceKey);

      chunkContainer.addChild(sprite);
    }

    // Store positions for hit-testing
    const hitData: AsteroidHit[] = asteroids.map((a) => ({
      id: a.id,
      x: a.x,
      y: a.y,
      r: asteroidRadius(a.size, a.kind, a),
    }));
    this.chunkAsteroidData.set(key, hitData);
    for (const h of hitData) {
      this.asteroidById.set(h.id, h);
    }

    this.chunkContainers.set(key, [chunkContainer, unscannedContainer, clusterContainer]);
    if (animations.length > 0) this.chunkAnimations.set(key, animations);
    this.scannedRoot.addChild(chunkContainer);
    this.unscannedRoot.addChild(unscannedContainer);
    this.clusterRoot.addChild(clusterContainer);
  }

  removeChunk(key: ChunkKey) {
    const existing = this.chunkContainers.get(key);
    if (!existing) return;
    // Sprites share the asteroid textures, so destroying children never frees them.
    for (const part of existing) part.destroy({ children: true });
    this.chunkContainers.delete(key);
    this.chunkAnimations.delete(key);

    // Clean up hit-test data for this chunk
    const hitData = this.chunkAsteroidData.get(key) ?? [];
    for (const h of hitData) {
      this.asteroidById.delete(h.id);
      this.debris.delete(h.id);
    }
    this.chunkAsteroidData.delete(key);
  }

  clear() {
    for (const key of [...this.chunkContainers.keys()]) {
      this.removeChunk(key);
    }
    this.asteroidById.clear();
    this.debris.clear();
    this.chunkAsteroidData.clear();
  }

  /**
   * Returns the asteroid at world position (wx, wy) within the given tolerance,
   * or null if none. Checks every chunk the reach around the point overlaps.
   * `tolerance` is the minimum clickable radius in world units (ensures
   * small asteroids are still clickable at low zoom).
   */
  hitTest(wx: number, wy: number, tolerance: number): AsteroidHit | null {
    const reach = Math.max(tolerance, MAX_ASTEROID_RADIUS);
    let best: AsteroidHit | null = null;
    let bestDist = Infinity;

    for (
      let cx = Math.floor((wx - reach) / CHUNK_SIZE);
      cx <= Math.floor((wx + reach) / CHUNK_SIZE);
      cx++
    ) {
      for (
        let cy = Math.floor((wy - reach) / CHUNK_SIZE);
        cy <= Math.floor((wy + reach) / CHUNK_SIZE);
        cy++
      ) {
        for (const a of this.chunkAsteroidData.get(chunkKey(cx, cy)) ?? []) {
          if (this.debris.get(a.id)?.parts[0]?.visible === false) continue;
          const dist = Math.hypot(wx - a.x, wy - a.y);
          const threshold = Math.max(a.r, tolerance);
          if (dist <= threshold && dist < bestDist) {
            bestDist = dist;
            best = a;
          }
        }
      }
    }

    return best;
  }

  /** Look up a loaded asteroid's position data by id. */
  getAsteroidPosition(id: string): AsteroidHit | undefined {
    return this.asteroidById.get(id);
  }

  /** Deterministically picks one of the 6 asteroid textures from an asteroid id. */
  private _textureFor(id: string): Texture {
    if (this.textures.length === 0) return Texture.WHITE;
    // Use the last 4 hex chars of the UUID for a uniform distribution
    const n = parseInt(id.replace(/-/g, '').slice(-4), 16);
    return this.textures[n % this.textures.length] ?? Texture.WHITE;
  }
}
