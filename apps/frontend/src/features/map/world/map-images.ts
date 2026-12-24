import { Assets, Sprite, type Texture } from 'pixi.js';

/** Painted map images. A file dropped into `assets/map` replaces its drawn stand-in, no code needed. */
const files = import.meta.glob<string>('../../../assets/map/*.webp', {
  eager: true,
  import: 'default',
  // Pixi fetches images, which the Content-Security-Policy forbids for inlined data: URLs.
  query: '?no-inline',
});

export type MapImage =
  | 'debris'
  | 'freighter-container'
  | 'freighter-tanker'
  | 'freighter-bulk'
  | 'ruin-ring'
  | 'ruin-outpost'
  | 'ruin-habitat'
  | 'gate-outer'
  | 'gate-inner'
  | 'ark'
  | 'dyson-fragment';

export const mapImageUrl = (name: MapImage, from = files): string | null =>
  from[`../../../assets/map/${name}.webp`] ?? null;

/** Null without a painted file, or when it fails to load. */
export async function loadMapImage(name: MapImage): Promise<Texture | null> {
  const url = mapImageUrl(name);
  return url === null ? null : Assets.load<Texture>(url).catch(() => null);
}

/** The painted image `size` units wide, loaded once something shows it; null without a file. */
export function mapImageSprite(name: MapImage, size: number): Sprite | null {
  if (mapImageUrl(name) === null) return null;
  const sprite = new Sprite();
  sprite.anchor.set(0.5);
  void loadMapImage(name).then((texture) => {
    if (!texture || sprite.destroyed) return;
    sprite.texture = texture;
    sprite.width = sprite.height = size;
  });
  return sprite;
}
