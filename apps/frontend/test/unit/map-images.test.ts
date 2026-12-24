import { expect, test } from 'vitest';
import { mapImageSprite, mapImageUrl } from '../../src/features/map/world/map-images';

test('a painted file is found by its name; without one the drawn stand-in stays', () => {
  const files = { '../../../assets/map/ark.webp': '/assets/ark-1a2b.webp' };
  expect(mapImageUrl('ark', files)).toBe('/assets/ark-1a2b.webp');
  expect(mapImageUrl('debris', files)).toBeNull();
  if (mapImageUrl('ark') === null) expect(mapImageSprite('ark', 100)).toBeNull();
});
