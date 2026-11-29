import { describe, expect, it } from 'vitest';
import { asteroidRadius } from '../../src/features/map/world/AsteroidLayer.js';
import { MAX_WRECK_RADIUS } from '../../src/features/map/world/wreck-shape.js';
import { asteroidKindLabel, wreckVariant } from '../../src/shared/lib/wrecks.js';

// Positions whose seed gives variants 0, 1 and 2.
const at = [
  { x: 0, y: 0 },
  { x: 2, y: 0 },
  { x: 1, y: 0 },
] as const;

describe('wreck shapes', () => {
  it('reads one of three looks from the position, so a regenerated world keeps the look', () => {
    expect(at.map(wreckVariant)).toEqual([0, 1, 2]);
    expect(wreckVariant({ x: 1.6, y: -0.2 })).toBe(1);
    expect(asteroidKindLabel('megastructure', at[1])).toBe('Derelict Ark');
    expect(asteroidKindLabel('ruin', at[2])).toBe('Station ruin');
  });

  it('sizes hits by kind and look: freighters by size class, landmarks by their own radius', () => {
    expect(asteroidRadius('medium')).toBe(24);
    expect(asteroidRadius('medium', 'debris')).toBe(24);
    expect(asteroidRadius('medium', 'freighter', at[0])).toBeCloseTo(31.2);
    expect(asteroidRadius('medium', 'freighter', at[1])).toBeCloseTo(36);
    expect(at.map((p) => asteroidRadius('large', 'ruin', p))).toEqual([200, 150, 260]);
    expect(asteroidRadius('massive', 'megastructure', at[1])).toBe(MAX_WRECK_RADIUS);
  });
});
