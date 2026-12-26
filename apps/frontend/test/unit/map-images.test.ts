import { expect, test } from 'vitest';
import { MAP_IMAGES, mapImageUrl } from '../../src/features/map/world/map-images';

test('every map image has its painted file', () => {
  expect(MAP_IMAGES.filter((name) => mapImageUrl(name) === null)).toEqual([]);
});
