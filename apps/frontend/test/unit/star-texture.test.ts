import { expect, test } from 'vitest';
import { starPixels } from '../../src/features/map/world/star-texture';

test('a star always looks the same, glows in its class colour and darkens towards the rim', () => {
  const size = 64;
  const red = starPixels('red', size);
  expect(starPixels('red', size)).toEqual(red);
  expect(starPixels('blue', size)).not.toEqual(red);

  // Sum of one channel over a ring, so single granules do not decide.
  const ring = (channel: number, from: number, to: number) => {
    let sum = 0;
    for (let index = 0; index < size * size; index += 1) {
      const r = Math.hypot((index % size) - 31.5, Math.floor(index / size) - 31.5) / 31;
      if (r >= from && r < to) sum += red[index * 4 + channel] ?? 0;
    }
    return sum / (to ** 2 - from ** 2);
  };
  const [RED, GREEN, BLUE] = [0, 1, 2] as const;
  expect(ring(GREEN, 0, 0.4)).toBeGreaterThan(ring(GREEN, 0.85, 0.97) * 2);
  expect(ring(RED, 0.85, 0.97)).toBeGreaterThan(ring(BLUE, 0.85, 0.97) * 3);
  expect(red[3]).toBe(0);
});
