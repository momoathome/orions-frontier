import { CanvasSource, Container, Rectangle, Sprite, Texture } from 'pixi.js';
import {
  silhouetteKeys,
  silhouetteOutline,
  type SilhouetteKey,
} from '../../../shared/lib/ship-silhouettes.js';

// Ships as tinted sprites from one atlas drawn at first use: a flat shape for small sizes, a dark
// hull with a bright edge for large ones, and the two halves of the flat one as wreckage.

const CELL = 256;
const COLUMNS = 4;
/** Length of a ship inside its cell; the rest keeps edges from bleeding into the neighbour. */
const DRAWN_LENGTH = 236;
/** From this length on screen a ship shows its dark hull; below, only its shape can be read. */
const HULL_MIN_PX = 28;

interface ShipTextures {
  flat: Texture;
  hull: Texture;
  bow: Texture;
  stern: Texture;
}

let atlas: Map<SilhouetteKey, ShipTextures> | null = null;

function shipTextures(key: SilhouetteKey): ShipTextures | undefined {
  atlas ??= drawAtlas();
  return atlas.get(key);
}

function drawAtlas(): Map<SilhouetteKey, ShipTextures> {
  const rows = Math.ceil(silhouetteKeys.length / COLUMNS);
  const canvas = document.createElement('canvas');
  canvas.width = COLUMNS * CELL;
  canvas.height = 2 * rows * CELL;
  const ctx = canvas.getContext('2d');
  const textures = new Map<SilhouetteKey, ShipTextures>();
  if (!ctx) return textures;
  const source = new CanvasSource({ resource: canvas, autoGenerateMipmaps: true });
  silhouetteKeys.forEach((key, index) => {
    const x = (index % COLUMNS) * CELL;
    const y = Math.floor(index / COLUMNS) * CELL;
    const outline = new Path2D();
    for (const [px, py] of silhouetteOutline(key, DRAWN_LENGTH)) outline.lineTo(px, py);
    outline.closePath();
    const draw = (top: number, paint: () => void) => {
      ctx.save();
      ctx.translate(x + CELL / 2, top + CELL / 2);
      paint();
      ctx.restore();
    };
    draw(y, () => {
      ctx.fillStyle = '#fff';
      ctx.fill(outline);
    });
    // Tinting multiplies: grey becomes the dark hull, white the bright edge.
    draw(y + rows * CELL, () => {
      ctx.fillStyle = '#383838';
      ctx.fill(outline);
      ctx.strokeStyle = ctx.fillStyle = '#fff';
      ctx.lineWidth = 5;
      // Mitred corners of a long nose would reach into the neighbouring cell.
      ctx.lineJoin = 'round';
      ctx.stroke(outline);
      ctx.clip(outline);
      ctx.globalAlpha = 0.75;
      ctx.fillRect(-0.26 * DRAWN_LENGTH, -4, 0.34 * DRAWN_LENGTH, 8);
    });
    const part = (left: number, top: number, width: number) =>
      new Texture({ source, frame: new Rectangle(left, top, width, CELL) });
    textures.set(key, {
      flat: part(x, y, CELL),
      hull: part(x, y + rows * CELL, CELL),
      stern: part(x, y, CELL / 2),
      bow: part(x + CELL / 2, y, CELL / 2),
    });
  });
  return textures;
}

export interface ShipPose {
  x: number;
  y: number;
  angle: number;
  length: number;
  tint: number;
  alpha: number;
}

/** A pool of sprites refilled every frame: `begin`, any number of ships, `end`. */
export class ShipSprites {
  readonly container = new Container();
  private pool: Sprite[] = [];
  private used = 0;

  begin(): void {
    this.used = 0;
  }

  end(): void {
    for (let index = this.used; index < this.pool.length; index += 1) {
      const sprite = this.pool[index];
      if (sprite) sprite.visible = false;
    }
  }

  ship(key: SilhouetteKey, pose: ShipPose, zoom: number): void {
    const textures = shipTextures(key);
    if (!textures) return;
    this.place(pose.length * zoom >= HULL_MIN_PX ? textures.hull : textures.flat, 0.5, pose);
  }

  /** Both halves drifting `apart` along the ship's axis, each turned its own way. */
  wreck(key: SilhouetteKey, pose: ShipPose, apart: number, turn: number): void {
    const textures = shipTextures(key);
    if (!textures) return;
    for (const [texture, anchor, side] of [
      [textures.bow, 0, 1],
      [textures.stern, 1, -1],
    ] as const) {
      this.place(texture, anchor, {
        ...pose,
        x: pose.x + (Math.cos(pose.angle) * apart * side) / 2,
        y: pose.y + (Math.sin(pose.angle) * apart * side) / 2,
        angle: pose.angle + turn * side,
      });
    }
  }

  private place(texture: Texture, anchorX: number, pose: ShipPose): void {
    let sprite = this.pool[this.used];
    if (!sprite) {
      sprite = new Sprite();
      this.pool.push(sprite);
      this.container.addChild(sprite);
    }
    this.used += 1;
    sprite.visible = true;
    sprite.texture = texture;
    sprite.anchor.set(anchorX, 0.5);
    sprite.position.set(pose.x, pose.y);
    sprite.rotation = pose.angle;
    sprite.scale.set(pose.length / DRAWN_LENGTH);
    sprite.tint = pose.tint;
    sprite.alpha = pose.alpha;
  }
}
