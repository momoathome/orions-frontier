import type { CombatContact, CombatReport } from '@orions-frontier/shared';
import { expect, test } from 'vitest';
import { battleFrame } from '../../src/features/map/world/battle-scene';
import { BattlePlayer } from '../../src/features/map/world/battle-player';

const NOW = Date.parse('2026-12-24T12:00:00.000Z');

/** Two single ships, so the scene lasts 30 seconds; it began `ago` seconds before NOW. */
const battle = (id: string, ago = 1, x = 0): CombatContact => ({
  kind: 'contact',
  stationId: 'station',
  bearing: 0,
  id,
  x,
  y: 0,
  arrivesAt: new Date(NOW - ago * 1_000).toISOString(),
  returnTripId: `return-${id}`,
  winner: 'attacker',
  stationDestroyed: false,
  attackers: { before: 'small', after: 'small' },
  defenders: { before: 'small', after: null },
});

const report: CombatReport = {
  id: 'replayed',
  attackerStationId: 'a',
  defenderStationId: 'd',
  attackerUserId: 'ua',
  defenderUserId: 'ud',
  side: 'attacker',
  attackerFleet: { merlin: 4 },
  attackerAmount: 4,
  attackerShipAttack: null,
  attacker: null,
  defender: { userName: 'P', allianceTag: null, stationName: 'S', x: 0, y: 0 },
  attackerLosses: 0,
  defenderLosses: 4,
  attackerShipLosses: {},
  defenderShipLosses: { mole: 4 },
  winner: 'attacker',
  loot: {},
  bombersShotDown: 0,
  targetHit: false,
  integrityDamage: 0,
  defenderIntegrity: 100,
  coreProtected: null,
  stationDestroyed: false,
  bombTarget: null,
  levelsLost: 0,
  buildingDamage: null,
  scouting: { stationDefense: 0, dockedShips: { mole: 4 } },
  status: 'resolved',
  arrivesAt: '2026-12-20T12:00:00.000Z',
  createdAt: '2026-12-20T11:00:00.000Z',
  resolvedAt: null,
  returnTripId: 'flight-home',
};

const ids = (player: BattlePlayer, ms: number) =>
  player.advance(ms).map(({ plan }) => plan.battle.id);

test('a battle plays once, however often the server lists it', () => {
  const player = new BattlePlayer();
  player.addLive([battle('a')], NOW);
  expect(player.advance(1_000)[0]?.second).toBe(1);
  expect(player.heldTrips()).toEqual(new Set(['return-a']));
  player.addLive([battle('a')], NOW + 5_000);
  expect(ids(player, 28_000)).toEqual(['a']);
  expect(ids(player, 2_000)).toEqual([]);
  player.addLive([battle('a')], NOW + 31_000);
  expect(ids(player, 0)).toEqual([]);
  // The survivors' flight and the debris show up now.
  expect(player.heldTrips().size).toBe(0);
  expect(player.heldDebris()).toEqual([]);
});

test('a late viewer joins midway, a much later one sees nothing', () => {
  const player = new BattlePlayer();
  player.addLive([battle('late', 20), battle('over', 60, 5_000)], NOW);
  expect(player.advance(0).map(({ plan, second }) => [plan.battle.id, second])).toEqual([
    ['late', 20],
  ]);
});

test('an older field at the same station is not held back', () => {
  const player = new BattlePlayer();
  player.addLive([battle('a')], NOW);
  expect(player.heldDebris()).toEqual([{ x: 0, y: 0, since: NOW - 1_000 }]);
});

test('waves at one station take turns and hurry, other stations play alongside', () => {
  const player = new BattlePlayer();
  player.addLive([battle('first'), battle('second'), battle('elsewhere', 1, 5_000)], NOW);
  expect(ids(player, 7_000)).toEqual(['first', 'elsewhere']);
  // 30 seconds at four times the pace.
  expect(ids(player, 1_000)).toEqual(['elsewhere']);
  expect(ids(player, 0)).toEqual(['second', 'elsewhere']);
  // The second wave's fleet is held back while it still waits or plays.
  expect(player.heldTrips()).toEqual(new Set(['return-second', 'return-elsewhere']));
});

test('a replay plays at the chosen speed, skips to the result and starts over', () => {
  const player = new BattlePlayer();
  player.addLive([battle('live')], NOW);
  expect(player.startReplay(report)?.battle.id).toBe('replayed');
  // The live battle at the same station stays out of the picture.
  expect(ids(player, 0)).toEqual(['replayed']);
  player.setReplaySpeed(2);
  player.advance(5_000);
  expect(player.replayState()).toMatchObject({ second: 10, seconds: 30, speed: 2, ended: false });
  expect(player.heldTrips()).toContain('flight-home');
  player.skipReplay();
  expect(player.replayState()).toMatchObject({ second: 26, decided: true, ended: false });
  player.skipReplay();
  expect(player.replayState()).toMatchObject({ second: 30, ended: true });
  expect(player.heldTrips()).not.toContain('flight-home');
  // Over: the live battle at the station is back in the picture.
  expect(ids(player, 0)).toEqual(['live']);
  player.restartReplay();
  expect(player.replayState()).toMatchObject({ second: 0, ended: false });
  player.stopReplay();
  expect(player.replayState()).toBeNull();
});

test('the still of a destroyed station shows it falling apart', () => {
  const player = new BattlePlayer(() => true);
  player.startReplay({ ...report, stationDestroyed: true });
  const [scene] = player.advance(0);
  if (!scene) throw new Error('no scene');
  const { stationBreak } = battleFrame(scene.plan, scene.second);
  expect(stationBreak).toBeGreaterThan(0.2);
  expect(stationBreak).toBeLessThan(0.8);
});

test('reduced motion shows a still of the result', () => {
  const player = new BattlePlayer(() => true);
  player.addLive([battle('live', 1, 5_000)], NOW);
  player.startReplay(report);
  const first = player.advance(0);
  const later = player.advance(3_000);
  expect(first).toHaveLength(2);
  expect(player.heldTrips()).toContain('flight-home');
  expect(later).toEqual(first);
  expect(player.replayState()).toMatchObject({ still: true, ended: true });
});

test('reduced motion takes a destroyed station off the map at once', () => {
  const player = new BattlePlayer(() => true);
  player.addLive([{ ...battle('a'), stationDestroyed: true }], NOW);
  player.advance(16);
  expect(player.doomedStations()).toEqual([{ stationId: 'station', fallen: true }]);
});

test('a destroyed station leaves the map when it falls, live only', () => {
  const player = new BattlePlayer();
  player.addLive([{ ...battle('a', 1, 500), stationDestroyed: true }], NOW);
  player.advance(27_000);
  expect(player.doomedStations()).toEqual([{ stationId: 'station', fallen: false }]);
  player.advance(2_000);
  expect(player.doomedStations()).toEqual([{ stationId: 'station', fallen: true }]);
  // Someone may have settled there since: a replay takes nothing off the map.
  player.startReplay({ ...report, stationDestroyed: true });
  player.advance(60_000);
  player.advance(1_000);
  expect(player.doomedStations()).toEqual([]);
});
