import { Graphics } from 'pixi.js';
import { expect, test } from 'vitest';
import { TripLayer } from '../../src/features/map/world/TripLayer';

/** Strokes and fills of one redraw with a single flight that left `seconds` ago. */
function drawnSteps(warp: boolean, seconds: number, calm = false) {
  const layer = new TripLayer(() => null);
  const departedAt = Date.now() - seconds * 1_000;
  layer.setTrips([
    {
      kind: 'own_trip',
      id: 'flight',
      fromX: 0,
      fromY: 0,
      toX: 9_000,
      toY: 0,
      departedAt,
      arrivesAt: departedAt + 3_600_000,
      purpose: 'expedition',
      groupSize: 1,
      warp,
    },
  ]);
  layer.redraw(0, calm);
  const graphics = layer.container.children[0];
  if (!(graphics instanceof Graphics)) throw new Error('TripLayer draws into one Graphics');
  return graphics.context.instructions.length;
}

test('a warp flight pulls a trail and flashes only right after its start', () => {
  const plain = drawnSteps(false, 600);
  const trail = drawnSteps(true, 600);
  expect(trail).toBeGreaterThan(plain);
  // The flash adds its disc and ring; reduced motion leaves them out.
  expect(drawnSteps(true, 1)).toBe(trail + 2);
  expect(drawnSteps(true, 1, true)).toBe(trail);
});
