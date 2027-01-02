import type { CombatContact, CombatReport } from '@orions-frontier/shared';
import { describe, expect, test } from 'vitest';
import {
  battleFrame,
  contactBattle,
  planBattle,
  reportBattle,
  type BattlePlan,
  type BattleSide,
} from '../../src/features/map/world/battle-scene';

const party = (x: number, y: number) => ({
  userName: 'Pilot',
  allianceTag: null,
  stationName: 'Station',
  x,
  y,
});

/** 40 fighters and 4 Hammers beat 30 docked ships; half of the Merlins fall. */
const report = (changes: Partial<CombatReport> = {}): CombatReport => ({
  id: '6d1f0f0e-0000-4000-8000-000000000001',
  attackerStationId: 'a',
  defenderStationId: 'd',
  attackerUserId: 'ua',
  defenderUserId: 'ud',
  side: 'attacker',
  attackerFleet: { merlin: 40, hammer: 4 },
  attackerAmount: 44,
  attackerShipAttack: null,
  attacker: party(1_000, 0),
  defender: party(0, 0),
  attackerLosses: 20,
  defenderLosses: 30,
  attackerShipLosses: { merlin: 20 },
  defenderShipLosses: { comet: 20, reaper: 1, mole: 9 },
  winner: 'attacker',
  loot: { carbon: 500 },
  bombersShotDown: 0,
  targetHit: true,
  integrityDamage: 20,
  defenderIntegrity: 80,
  coreProtected: true,
  stationDestroyed: false,
  bombTarget: null,
  levelsLost: 0,
  buildingDamage: null,
  scouting: { stationDefense: 30, dockedShips: { comet: 20, reaper: 1, mole: 9 } },
  status: 'returning',
  arrivesAt: '2026-12-24T12:00:00.000Z',
  createdAt: '2026-12-24T11:00:00.000Z',
  resolvedAt: null,
  returnTripId: 'flight-home',
  ...changes,
});

const plan = (changes: Partial<CombatReport> = {}) => {
  const battle = reportBattle(report(changes));
  if (!battle) throw new Error('no battle');
  return planBattle(battle);
};
const side = (scene: BattlePlan, name: BattleSide) =>
  scene.ships.filter((ship) => ship.side === name);
const survivors = (scene: BattlePlan, name: BattleSide, key?: string) =>
  battleFrame(scene, scene.seconds * 0.9).ships.filter(
    ({ ship }) => ship.side === name && (key === undefined || ship.key === key)
  ).length;

describe('battle scene', () => {
  test('ends as the report says', () => {
    const scene = plan();
    expect(survivors(scene, 'defender')).toBe(0);
    expect(survivors(scene, 'attacker', 'hammer')).toBe(4);
    const merlins = side(scene, 'attacker').filter((ship) => ship.key === 'merlin').length;
    expect(survivors(scene, 'attacker', 'merlin')).toBe(merlins / 2);
    // Nobody is dead before the first shot.
    expect(battleFrame(scene, 0).ships).toHaveLength(scene.ships.length);
  });

  test('a beaten attacker loses every ship, the defenders keep theirs', () => {
    const scene = plan({
      winner: 'defender',
      attackerShipLosses: { merlin: 40, hammer: 4 },
      defenderShipLosses: { comet: 1 },
      loot: {},
      targetHit: false,
    });
    expect(survivors(scene, 'attacker')).toBe(0);
    // One of 20 Comets is lost: one wreck shows, not a rounded-away zero.
    expect(survivors(scene, 'defender')).toBe(side(scene, 'defender').length - 1);
    expect(battleFrame(scene, scene.seconds * 0.95).bombs).toEqual([]);
  });

  test.each([
    [{ merlin: 4 }, { mole: 4 }, 30],
    [{ merlin: 20 }, { mole: 20 }, 50],
    [{ merlin: 400 }, { mole: 1_000 }, 90],
    [{ merlin: 400 }, {}, 12],
  ])('%o against %o lasts %i seconds', (attackerFleet, dockedShips, seconds) => {
    const scene = plan({
      attackerFleet,
      attackerShipLosses: {},
      defenderShipLosses: dockedShips,
      scouting: { stationDefense: 0, dockedShips },
    });
    expect(scene.seconds).toBe(seconds);
  });

  test('a huge fleet stays drawable and keeps every type', () => {
    const attackerFleet = { merlin: 5_000, comet: 2_000, javelin: 900, ares: 300, reaper: 1 };
    const attackers = side(plan({ attackerFleet, attackerShipLosses: { reaper: 1 } }), 'attacker');
    expect(attackers.length).toBeLessThanOrEqual(60);
    expect(new Set(attackers.map((ship) => ship.key))).toEqual(new Set(Object.keys(attackerFleet)));
  });

  test('ships of one side never start inside each other', () => {
    const ships = side(plan({ attackerFleet: { reaper: 8, horus: 9, merlin: 60 } }), 'attacker');
    for (const a of ships) {
      for (const b of ships) {
        if (a.index >= b.index) continue;
        const room = (a.length + b.length) / 2;
        expect(Math.max(Math.abs(a.u - b.u), Math.abs(a.v - b.v))).toBeGreaterThanOrEqual(room);
      }
    }
  });

  test('enemies nobody lived to report fire unseen', () => {
    const scene = plan({
      winner: 'defender',
      attackerShipLosses: { merlin: 40, hammer: 4 },
      defenderShipLosses: null,
      scouting: null,
    });
    const frames = Array.from({ length: scene.seconds }, (_, second) => battleFrame(scene, second));
    expect(frames.some((frame) => frame.shots.some((shot) => shot.side === 'defender'))).toBe(true);
    expect(
      frames.flatMap((frame) => frame.ships).every(({ ship }) => ship.side === 'attacker')
    ).toBe(true);
  });

  test('a foreign battle shows no ship types', () => {
    const contact: CombatContact = {
      kind: 'contact',
      stationId: 'station',
      bearing: 0,
      id: 'contact-1',
      x: 0,
      y: 0,
      arrivesAt: '2026-12-24T12:00:00.000Z',
      returnTripId: null,
      winner: 'attacker',
      stationDestroyed: false,
      attackers: { before: 'large', after: 'medium' },
      defenders: { before: 'small', after: null },
    };
    const scene = planBattle(contactBattle(contact));
    expect(scene.ships.every((ship) => ship.key === null)).toBe(true);
    expect(scene.bearing).toBe(contact.bearing);
    expect(survivors(scene, 'defender')).toBe(0);
    expect(survivors(scene, 'attacker')).toBeLessThan(side(scene, 'attacker').length);
  });

  test('every loss is shot down by an enemy still in the fight', () => {
    const lost = { merlin: 40, hammer: 4 };
    for (const scene of [
      plan(),
      plan({ winner: 'defender', attackerShipLosses: lost, defenderShipLosses: { comet: 1 } }),
      // Only the station is left to shoot back.
      plan({
        winner: 'defender',
        attackerShipLosses: lost,
        defenderShipLosses: {},
        scouting: { stationDefense: 900, dockedShips: {} },
      }),
    ]) {
      for (const victim of scene.ships) {
        if (victim.diesAt === null || victim.hitAt === null) continue;
        const { killer, hitAt } = victim;
        const shooter = scene.ships[killer ?? -1];
        expect(killer).not.toBeNull();
        if (shooter) {
          expect(shooter.side).not.toBe(victim.side);
          expect(shooter.diesAt ?? Infinity).toBeGreaterThan(hitAt);
        } else expect(victim.side).toBe('attacker');
        const { ships, shots } = battleFrame(scene, hitAt - 0.01);
        const target = ships.find(({ ship }) => ship.index === victim.index);
        expect(
          shots.some((shot) => shot.lethal && shot.toX === target?.x && shot.toY === target.y)
        ).toBe(true);
      }
    }
  });

  test('a capital ship burns between the deadly hit and its end', () => {
    const scene = plan();
    const reaper = scene.ships.find((ship) => ship.key === 'reaper');
    if (!reaper?.diesAt || !reaper.hitAt) throw new Error('the reaper falls');
    expect(reaper.hitAt).toBeLessThan(reaper.diesAt);
    const burning = battleFrame(scene, reaper.hitAt + 0.05);
    expect(burning.ships.some(({ ship }) => ship === reaper)).toBe(true);
    expect(burning.blasts.some((blast) => blast.ring === 0)).toBe(true);
  });

  test('the same battle always plays the same', () => {
    expect(battleFrame(plan(), 17.3)).toEqual(battleFrame(plan(), 17.3));
  });

  test('an attack that never fought has no scene', () => {
    expect(reportBattle(report({ winner: null }))).toBeNull();
  });
});
