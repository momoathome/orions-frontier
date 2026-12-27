import { spacecrafts } from '@orions-frontier/game-config';
import { describe, expect, test } from 'vitest';
import {
  silhouetteKeys,
  silhouetteOutline,
  type SilhouetteKey,
} from '../../src/shared/lib/ship-silhouettes';

/** Cells per side: about the size a ship has on screen when its outline first shows. */
const GRID = 24;
/** Shared area over total area of two outlines; the first drafts of Ares and Titan had 0.87. */
const MAX_OVERLAP = 0.7;

function isInside(outline: [number, number][], x: number, y: number): boolean {
  let inside = false;
  outline.forEach(([ax, ay], index) => {
    const [bx, by] = outline[(index + 1) % outline.length] ?? [0, 0];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}

/** The outline as filled cells, every ship at the same length: only the shape counts. */
function cells(key: SilhouetteKey): boolean[] {
  const outline = silhouetteOutline(key, GRID);
  return Array.from({ length: GRID * GRID }, (_, index) =>
    isInside(outline, (index % GRID) + 0.5 - GRID / 2, Math.floor(index / GRID) + 0.5 - GRID / 2)
  );
}

function overlap(a: boolean[], b: boolean[]): number {
  const shared = a.filter((cell, index) => cell && b[index]).length;
  const total = a.filter((cell, index) => cell || b[index]).length;
  return shared / total;
}

describe('ship silhouettes', () => {
  test('every ship that can dock, and so fight, has one', () => {
    expect([...silhouetteKeys].sort()).toEqual(spacecrafts.map((craft) => craft.key).sort());
  });

  test.each(silhouetteKeys)(
    '%s spans its length and fits its sprite cell on both sides of the axis',
    (key) => {
      const outline = silhouetteOutline(key, 100);
      const xs = outline.map(([x]) => x);
      expect(Math.max(...xs)).toBe(50);
      expect(Math.min(...xs)).toBe(-50);
      expect(outline[0]?.[1]).toBe(0);
      const ys = outline.map(([, y]) => y);
      expect(Math.max(...ys)).toBeGreaterThan(0);
      expect(Math.max(...ys)).toBeLessThanOrEqual(50);
      expect(Math.min(...ys)).toBeLessThan(0);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(-50);
    }
  );

  test('no two ships look alike at a small size', () => {
    const shapes = silhouetteKeys.map((key) => ({ key, cells: cells(key) }));
    const alike = shapes.flatMap((a, index) =>
      shapes
        .slice(index + 1)
        .map((b) => ({ pair: `${a.key}/${b.key}`, overlap: overlap(a.cells, b.cells) }))
        .filter((entry) => entry.overlap > MAX_OVERLAP)
    );
    expect(alike).toEqual([]);
  });
});
