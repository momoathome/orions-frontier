import assert from 'node:assert/strict';
import test from 'node:test';
import { SeededRng } from '../../src/lib/world-gen/rng.js';
import {
  type BotPlace,
  chooseSlot,
  type SettledStation,
} from '../../src/services/bot/placement.js';

const player = (x: number, over: Partial<SettledStation> = {}): SettledStation => ({
  x,
  y: 0,
  owner: 'player',
  active: true,
  newcomer: false,
  ...over,
});
/** One slot beside each of four places far from each other. */
const slots = [0, 50_000, 100_000, 150_000].map((x) => ({ x: x + 2_000, y: 0 }));

/** How often each slot is drawn in 400 draws. */
function draws(stations: SettledStation[], place: BotPlace = 'near_players') {
  const counts = slots.map(() => 0);
  for (let n = 0; n < 400; n++) {
    const slot = chooseSlot(new SeededRng(`draw-${n}`), slots, stations, place, 'weak');
    counts[slots.indexOf(slot!)]! += 1;
  }
  return counts;
}

test('groups of active players attract most bots, inactive players and empty space none', () => {
  const group = [player(0), player(500), player(1_000)];
  const world = [...group, player(50_000), player(100_000, { active: false })];
  const [near, alone, inactive, empty] = draws(world);
  assert.ok(near! > 2 * alone! && alone! > 0, `${near} beside the group, ${alone} beside one`);
  assert.deepEqual([inactive, empty], [0, 0]);

  const anywhere = draws(world, 'anywhere');
  assert.ok(Math.min(...anywhere) > 60, `anywhere draws evenly: ${anywhere.join(', ')}`);
  assert.ok(Math.min(...draws([])) > 60, 'without players too');
});

test('bots do not pile up in one place', () => {
  const bot = player(2_500, { owner: 'bot', active: false });
  const [crowded, free] = draws([player(0), player(50_000), bot, bot, bot]);
  assert.ok(free! > 2 * crowded!, `${crowded} beside three bots, ${free} beside none`);
});

test('the same seed draws the same slot, and no strong bot settles beside a newcomer', () => {
  const draw = (place: BotPlace, strength: 'weak' | 'strong', stations: SettledStation[]) =>
    chooseSlot(new SeededRng('same'), slots, stations, place, strength);
  const world = [player(0, { newcomer: true }), player(50_000)];
  assert.equal(draw('anywhere', 'weak', world), draw('anywhere', 'weak', world));

  const besideNewcomer = { x: 0, y: 0 };
  assert.equal(draw(besideNewcomer, 'weak', world), slots[0]);
  assert.equal(draw(besideNewcomer, 'strong', world), undefined);
  assert.equal(draw('near_players', 'strong', world), slots[1]);
  assert.equal(draw({ x: 25_000, y: 0 }, 'weak', world), undefined, 'out of reach');
});
