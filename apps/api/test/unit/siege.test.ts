import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applySiegeDamage,
  currentDamage,
  levelToughness,
  pointDefenseKills,
  repairFactor,
  researchModifiers,
  siegeDamage,
} from '@orions-frontier/game-config';

const siege = researchModifiers({ siege_doctrine: 5 }).siegeDamage;
const control = researchModifiers({ damage_control: 1 }).siegeDamageTaken;

test('toughness grows by a fifth per level; research changes the damage', () => {
  assert.deepEqual([0, 1, 5, 10, 15, 20].map(levelToughness), [0, 12, 25, 62, 154, 383]);
  assert.equal(siegeDamage(10), 100);
  assert.equal(siegeDamage(10, siege), 150);
  assert.equal(siegeDamage(10, control), 80);
  assert.equal(siegeDamage(10, siege * control), 120);
});

test('one hit takes several levels, keeps the leftover and stops at level 1', () => {
  const three = levelToughness(10) + levelToughness(9) + levelToughness(8);
  assert.deepEqual(applySiegeDamage('dock', { dock: 10 }, three + 7), {
    levels: { dock: 7 },
    leftover: 7,
    destroyed: false,
  });
  assert.deepEqual(applySiegeDamage('dock', { dock: 10 }, 61), {
    levels: { dock: 10 },
    leftover: 61,
    destroyed: false,
  });
  for (const coreProtected of [true, false]) {
    assert.deepEqual(applySiegeDamage('dock', { dock: 3 }, 10_000, coreProtected), {
      levels: { dock: 1 },
      leftover: 0,
      destroyed: false,
    });
  }
});

test('only an unprotected Core falls below level 1, from any level in one hit', () => {
  const whole = levelToughness(3) + levelToughness(2) + levelToughness(1);
  const hit = (damage: number, coreProtected: boolean) =>
    applySiegeDamage('core', { core: 3 }, damage, coreProtected);
  assert.deepEqual(hit(whole, false), { levels: { core: 0 }, leftover: 0, destroyed: true });
  assert.deepEqual(hit(whole - 1, false), {
    levels: { core: 1 },
    leftover: levelToughness(1) - 1,
    destroyed: false,
  });
  assert.deepEqual(hit(10_000, true), { levels: { core: 1 }, leftover: 0, destroyed: false });
});

test('leftover damage heals a tenth of the toughness per hour', () => {
  const at = new Date('2030-01-01T00:00:00Z');
  const after = (hours: number) =>
    currentDamage(50, at, new Date(at.getTime() + hours * 3_600_000), 10);
  assert.deepEqual(
    [0, 5, 10].map((hours) => Math.round(after(hours) * 10) / 10),
    [50, 19, 0]
  );
  assert.equal(currentDamage(50, null, at, 10), 0);
});

test('the defense loses its highest upgrade first, in key order on a tie, down to 0', () => {
  const levels = { armor_plating: 3, guardian_cannon: 3, defense_drones: 2, minefield: 0 };
  assert.deepEqual(applySiegeDamage('station_defense', levels, levelToughness(3) + 5), {
    levels: { ...levels, armor_plating: 2 },
    leftover: 5,
    destroyed: false,
  });
  const gone = { armor_plating: 0, guardian_cannon: 0, defense_drones: 0, minefield: 0 };
  for (const from of [levels, gone]) {
    assert.deepEqual(applySiegeDamage('station_defense', from, 10_000, false), {
      levels: gone,
      leftover: 0,
      destroyed: false,
    });
  }
});

test('Point Defense takes a quarter of the bombers, rounded up, if any upgrade stands', () => {
  const share = researchModifiers({ point_defense: 1 }).pointDefense;
  assert.deepEqual(
    [0, 1, 4, 5, 20].map((bombers) => pointDefenseKills(bombers, share, 1)),
    [0, 1, 1, 2, 5]
  );
  assert.equal(pointDefenseKills(20, share, 0), 0);
  assert.equal(pointDefenseKills(20, researchModifiers({}).pointDefense, 5), 0);
});

test('a level costs half up to the old peak and the full price above it', () => {
  assert.deepEqual(
    [6, 10, 11].map((level) => repairFactor(level, 10)),
    [0.5, 0.5, 1]
  );
});
