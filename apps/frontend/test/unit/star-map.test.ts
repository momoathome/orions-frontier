import { expect, test } from 'vitest';
import { createStarMap, type MapMessage } from '../../src/features/site/star-map';

function play(narrow: boolean) {
  const messages: MapMessage[] = [];
  const medals: string[] = [];
  const map = createStarMap(narrow, {
    onChange: () => undefined,
    onMessage: (message) => messages.push(message),
    onMedal: (medal) => medals.push(medal),
  });
  return { map, messages, medals };
}

test('the introduction and the traffic of the map earn nothing', () => {
  const { map, medals } = play(false);
  map.introduce();
  for (let i = 0; i < 200; i++) map.step(0.05);
  expect(map.tally()).toEqual({ sectors: 4, colonies: 0, allies: 0 });
  expect(medals).toEqual([]);
});

test('flights take time, and only an arrival opens a sector', () => {
  const { map, medals } = play(false);
  const sector = map.targets().find(({ kind }) => kind === 'sector');
  if (!sector) throw new Error('no sector to explore');
  map.choose(sector);
  map.step(0.05);
  expect(map.tally().sectors).toBe(3);
  expect(map.targets().some(({ key }) => key === sector.key)).toBe(false);
  for (let i = 0; i < 100; i++) map.step(0.05);
  expect(map.tally().sectors).toBe(4);
  expect(medals).toEqual(['into_the_dark']);
});

test.each([false, true])(
  'the buttons alone clear the map without motion (narrow: %s)',
  (narrow) => {
    const { map, medals } = play(narrow);
    map.toggleWarp();
    map.finish();
    expect(medals).toContain('warp_speed');
    for (let i = 0; i < 40 && (map.canExpand() || map.canAlly()); i++) {
      if (map.canAlly()) map.ally();
      map.finish();
      if (map.canExpand()) map.expand();
      map.finish();
    }
    expect(map.targets()).toEqual([]);
    expect(map.tally()).toEqual({
      sectors: map.sectors.length,
      colonies: map.slots.length,
      allies: map.stations.filter(({ side }) => side === 'ally').length,
    });
    expect(new Set(medals)).toEqual(new Set(['warp_speed', 'into_the_dark', 'new_horizons']));
  }
);
