import { Assets, Sprite, type Texture } from 'pixi.js';

/** Painted map images, one file in `assets/map` per name in `MAP_IMAGES`. */
const files = import.meta.glob<string>('../../../assets/map/*.webp', {
  eager: true,
  import: 'default',
  // Pixi fetches images, which the Content-Security-Policy forbids for inlined data: URLs.
  query: '?no-inline',
});

export const MAP_IMAGES = [
  'debris',
  'freighter-container',
  'freighter-tanker',
  'freighter-bulk',
  'ruin-ring',
  'ruin-outpost',
  'ruin-habitat',
  'gate-outer',
  'gate-inner',
  'ark',
  'dyson-fragment',
] as const;
export type MapImage = (typeof MAP_IMAGES)[number];

export const mapImageUrl = (name: MapImage): string | null =>
  files[`../../../assets/map/${name}.webp`] ?? null;

/** Null when the image fails to load. */
export async function loadMapImage(name: MapImage): Promise<Texture | null> {
  const url = mapImageUrl(name);
  if (url === null) return null;
  // Far out an image covers a few pixels; without mipmaps its detail turns to noise there.
  return Assets.load<Texture>({ src: url, data: { autoGenerateMipmaps: true } }).catch(() => null);
}

/** The painted image `size` units wide, loaded once something shows it. */
export function mapImageSprite(name: MapImage, size: number): Sprite {
  const sprite = new Sprite();
  sprite.anchor.set(0.5);
  void loadMapImage(name).then((texture) => {
    if (!texture || sprite.destroyed) return;
    sprite.texture = texture;
    sprite.width = sprite.height = size;
  });
  return sprite;
}
