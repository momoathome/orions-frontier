import { Graphics } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { drawDashedLine } from '../../src/features/map/world/RouteLayer';

/** The drawn dashes as [start, end] distances along a 40 long line, 8 on and 6 off. */
function dashes(phase: number): [number, number][] {
  const g = new Graphics();
  const starts = vi.spyOn(g, 'moveTo');
  const ends = vi.spyOn(g, 'lineTo');
  drawDashedLine(g, 0, 0, 40, 0, 8, 6, phase);
  return starts.mock.calls.map(([start], index) => [start, ends.mock.calls[index]?.[0] ?? NaN]);
}

test('dashes run from the start of the line to its end', () => {
  expect(dashes(0)).toEqual([
    [0, 8],
    [14, 22],
    [28, 36],
  ]);
  expect(dashes(3)).toEqual([
    [3, 11],
    [17, 25],
    [31, 39],
  ]);
  // The next dash slides in at the start, the last one leaves at the end.
  expect(dashes(10)).toEqual([
    [0, 4],
    [10, 18],
    [24, 32],
    [38, 40],
  ]);
  expect(dashes(14)).toEqual(dashes(0));
});
