import type { CombatReport } from '@orions-frontier/shared';
import { Graphics } from 'pixi.js';
import { expect, test } from 'vitest';
import { contactBattle, planBattle, reportBattle } from '../../src/features/map/world/battle-scene';
import { CombatLayer } from '../../src/features/map/world/CombatLayer';

// More than ever share a screen: battles are rare, and each draws at most 60 ships a side.
const BATTLES = 6;
/** A whole 60 Hz frame; the counts below are the real budget, as in trip-layer-frame. */
const FRAME_MS = 1_000 / 60;

const huge = {
  merlin: 900,
  comet: 700,
  javelin: 400,
  sentinel: 300,
  ares: 90,
  nova: 40,
  reaper: 9,
};
const report = (index: number): CombatReport => ({
  id: `battle-${index}`,
  attackerStationId: 'a',
  defenderStationId: 'd',
  attackerUserId: 'ua',
  defenderUserId: 'ud',
  side: 'attacker',
  attackerFleet: huge,
  attackerAmount: 2_439,
  attackerShipAttack: null,
  attacker: null,
  defender: { userName: 'P', allianceTag: null, stationName: 'S', x: index * 1_000, y: 0 },
  attackerLosses: 500,
  defenderLosses: 2_439,
  attackerShipLosses: { merlin: 500 },
  defenderShipLosses: huge,
  winner: 'attacker',
  loot: { carbon: 1 },
  bombersShotDown: 0,
  targetHit: true,
  integrityDamage: 10,
  defenderIntegrity: 90,
  coreProtected: true,
  stationDestroyed: false,
  bombTarget: null,
  levelsLost: 0,
  buildingDamage: null,
  scouting: { stationDefense: 1, dockedShips: huge },
  status: 'returning',
  arrivesAt: '2026-12-24T12:00:00.000Z',
  createdAt: '2026-12-24T11:00:00.000Z',
  resolvedAt: null,
  returnTripId: 'flight-home',
});

const reports = Array.from({ length: BATTLES }, (_, index) => {
  const battle = reportBattle(report(index));
  if (!battle) throw new Error('no battle');
  return planBattle(battle);
});
const contacts = Array.from({ length: BATTLES }, (_, index) =>
  planBattle(
    contactBattle({
      kind: 'contact',
      stationId: 'station',
      bearing: 0,
      id: `contact-${index}`,
      x: index * 1_000,
      y: 0,
      arrivesAt: '2026-12-24T12:00:00.000Z',
      returnTripId: null,
      winner: 'attacker',
      stationDestroyed: true,
      attackers: { before: 'huge', after: 'large' },
      defenders: { before: 'huge', after: null },
    })
  )
);

// Silhouettes are plain sprites and need a browser canvas; the drawn shapes are what costs.
test.each([
  { what: 'reports as swarms', plans: reports, zoom: 0.5 },
  { what: 'reports as symbols', plans: reports, zoom: 0.06 },
  { what: 'foreign battles close up', plans: contacts, zoom: 3 },
])('$what stay inside the drawing budget', ({ plans, zoom }) => {
  const layer = new CombatLayer();
  layer.setZoom(zoom);
  let fastest = Infinity;
  let draws = 0;
  let shapes = 0;
  for (let second = 0; second < 90; second += 1.5) {
    const started = performance.now();
    layer.redraw(
      plans.map((plan) => ({ plan, second: Math.min(second, plan.seconds) })),
      second * 1_000
    );
    fastest = Math.min(fastest, performance.now() - started);
    const steps = layer.container.children
      .filter((child) => child instanceof Graphics)
      .flatMap((graphics) => graphics.context.instructions);
    draws = Math.max(draws, steps.length);
    shapes = Math.max(
      shapes,
      steps.reduce(
        (sum, step) => sum + (step.action === 'texture' ? 0 : step.data.path.instructions.length),
        0
      )
    );
  }
  expect(shapes).toBeGreaterThan(BATTLES);
  expect(shapes).toBeLessThan(3_000);
  expect(draws).toBeLessThan(400);
  expect(fastest).toBeLessThan(FRAME_MS);
});
