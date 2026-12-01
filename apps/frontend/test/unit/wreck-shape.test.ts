import { describe, expect, it } from 'vitest';
import { asteroidRadius } from '../../src/features/map/world/AsteroidLayer.js';
import { MAX_WRECK_RADIUS } from '../../src/features/map/world/wreck-shape.js';
import { asteroidName, wreckVariant } from '@orions-frontier/shared';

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
  });

  it('names wrecks by kind and look, and asteroids by a code from size and position', () => {
    const named = (kind: 'asteroid' | 'freighter' | 'ruin' | 'megastructure', i: 0 | 1 | 2) =>
      asteroidName({ kind, size: 'medium', ...at[i] });
    expect(named('megastructure', 1)).toBe('Derelict Ark');
    expect(named('ruin', 2)).toBe('Habitat ruin');
    expect(named('freighter', 1)).toBe('Tanker wreck');
    expect(asteroidName({ kind: 'debris', size: 'small', x: 5, y: 5 })).toBe('Debris field');

    const rock = { kind: 'asteroid', size: 'large', x: 1200, y: -340 } as const;
    expect(asteroidName(rock)).toMatch(/^[A-HJ-NP-Z]{2}la[A-HJ-NP-Z]{2}-\d{3}$/);
    expect(asteroidName({ ...rock })).toBe(asteroidName(rock));
    expect(asteroidName({ ...rock, x: 1201 })).not.toBe(asteroidName(rock));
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
