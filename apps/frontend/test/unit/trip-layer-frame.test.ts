import { Graphics } from 'pixi.js';
import { expect, test } from 'vitest';
import { TripLayer, type ActiveMovement } from '../../src/features/map/world/TripLayer';

// A busy viewport at the widest zoom: every bot sector around the player is in view.
const CONTACTS = 1_500;
const OWN_TRIPS = 60;
const FRAMES = 120;
/** Fills and strokes per frame; contacts share a path per style, so only fleets and trips add more. */
const MAX_DRAWS = 1_000;
/**
 * A whole 60 Hz frame for the fastest redraw. Wall time depends on the machine and its load, so it
 * only catches runaway work, such as a loop over all pairs; the counts above are the real budget.
 */
const FRAME_MS = 1_000 / 60;

function busySky(now: number): ActiveMovement[] {
  const movements: ActiveMovement[] = [];
  for (let index = 0; index < CONTACTS; index += 1) {
    const halted = index % 3 === 0;
    movements.push({
      kind: 'radar_contact',
      id: `contact-${index}`,
      x: (index % 50) * 300,
      y: Math.floor(index / 50) * 300,
      observedAt: now,
      velocityX: halted ? 0 : 40,
      velocityY: halted ? 0 : -25,
      signature: index % 4 === 0 ? 'fighter' : index % 4 === 1 ? 'miner' : null,
      // Scanned fighters fly as wedges, the costliest marker.
      ...(index % 4 === 0 && { sizeClass: 'large' as const }),
    });
  }
  for (let index = 0; index < OWN_TRIPS; index += 1) {
    movements.push({
      kind: 'own_trip',
      id: `trip-${index}`,
      fromX: 0,
      fromY: 0,
      toX: 4_000,
      toY: index * 50,
      departedAt: now - 10_000,
      arrivesAt: now + 50_000,
      purpose: index % 2 ? 'mine' : 'combat',
      groupSize: 12,
      ...(index % 2 === 0 && { formation: { light: 120, capital: 6 } }),
    });
  }
  return movements;
}

/** What one redraw hands to Pixi: the same on every machine. */
function drawnWork(layer: TripLayer) {
  const graphics = layer.container.children[0];
  if (!(graphics instanceof Graphics)) throw new Error('TripLayer draws into one Graphics');
  const { instructions } = graphics.context;
  const shapes = instructions.reduce(
    (sum, step) => sum + (step.action === 'texture' ? 0 : step.data.path.instructions.length),
    0
  );
  return { draws: instructions.length, shapes };
}

// Zoomed far out fleets are single arrows; at full zoom every wedge draws its ships.
test.each([
  { zoom: 0.06, maxShapes: 13_000 },
  { zoom: 1, maxShapes: 31_000 },
])('redrawing a busy sky at zoom $zoom stays inside its budget', ({ zoom, maxShapes }) => {
  // Every halted contact sits at an asteroid, the costlier orbit path.
  const layer = new TripLayer(() => 24);
  layer.setScannerCircles([{ x: 0, y: 0, range: 3_300 }]);
  layer.setZoom(zoom);
  layer.setTrips(busySky(Date.now()));

  let fastest = Infinity;
  for (let frame = 0; frame < FRAMES; frame += 1) {
    const started = performance.now();
    layer.redraw();
    fastest = Math.min(fastest, performance.now() - started);
  }

  const { draws, shapes } = drawnWork(layer);
  // An empty sky would pass any upper limit.
  expect(shapes).toBeGreaterThan(CONTACTS);
  expect(draws).toBeLessThan(MAX_DRAWS);
  expect(shapes).toBeLessThan(maxShapes);
  expect(fastest).toBeLessThan(FRAME_MS);
});
