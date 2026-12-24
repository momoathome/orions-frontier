import { expect, test } from 'vitest';
import { Camera } from '../../src/features/map/world/Camera';
import { START_REACH } from '../../src/features/map/world/constants';

test.each([
  [2_360, 1_230],
  [900, 1_300],
  [360, 600],
])('the start view of a %i x %i map shows everything around the station', (width, height) => {
  const camera = new Camera();
  camera.resize(width, height);
  camera.show(300, -200, START_REACH, 0);
  const { left, right, top, bottom } = camera.getVisibleBounds();
  expect(Math.min(300 - left, right - 300)).toBeGreaterThanOrEqual(START_REACH - 0.001);
  expect(Math.min(-200 - top, bottom + 200)).toBeGreaterThanOrEqual(START_REACH - 0.001);
  // No farther out than needed: one direction fits exactly.
  expect(Math.min(right - 300, bottom + 200)).toBeCloseTo(START_REACH);
});
