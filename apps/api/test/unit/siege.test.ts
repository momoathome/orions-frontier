import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applySiegeDamage,
  currentDamage,
  currentIntegrity,
  integrityWaveDamage,
  levelToughness,
  repairFactor,
  researchModifiers,
  siegeDamage,
  stationBrace,
  stationHull,
} from '@orions-frontier/game-config';
import { buildingKeys, type BuildingKey } from '@orions-frontier/shared';

const allAt = (level: number) => Object.fromEntries(buildingKeys.map((key) => [key, level]));
const siege = researchModifiers({ siege_doctrine: 5 }).siegeDamage;
const control = researchModifiers({ damage_control: 1 }).integrityDamageTaken;

/** Waves until the integrity is gone, one right after the other. */
function waves(level: number, bombers: number, factor = 1): number {
  let integrity = 100;
  let count = 0;
  while (integrity > 0) {
    integrity -= integrityWaveDamage(bombers, allAt(level), factor);
    count++;
  }
  return count;
}

test('toughness grows per level and sets how many bombers a level takes', () => {
  assert.deepEqual([0, 1, 5, 10, 15, 20].map(levelToughness), [0, 20, 31, 55, 98, 172]);
  const bombersFor = (level: number, lost: number) => {
    let bombers = 1;
    while (
      (applySiegeDamage('dock', { dock: level }, siegeDamage(bombers)).levels.dock ?? 0) >
      level - lost
    )
      bombers++;
    return bombers;
  };
  assert.deepEqual(
    [5, 10, 15, 20].map((level) => bombersFor(level, 1)),
    [4, 6, 10, 18]
  );
  assert.deepEqual(
    [5, 10, 15, 20].map((level) => bombersFor(level, 3)),
    [9, 15, 27, 47]
  );
  assert.deepEqual(
    [5, 10, 15, 20].map((level) => bombersFor(level, level - 1)),
    [11, 33, 73, 142]
  );
});

test('one hit takes several levels, keeps the leftover and stops at level 1', () => {
  // 150 − 55 − 50 − 44 for levels 10, 9 and 8.
  assert.deepEqual(applySiegeDamage('dock', { dock: 10 }, 150), {
    levels: { dock: 7 },
    leftover: 150 - levelToughness(10) - levelToughness(9) - levelToughness(8),
  });
  assert.deepEqual(applySiegeDamage('core', { core: 10 }, 54), {
    levels: { core: 10 },
    leftover: 54,
  });
  assert.deepEqual(applySiegeDamage('core', { core: 3 }, 10_000), {
    levels: { core: 1 },
    leftover: 0,
  });
  assert.equal(siegeDamage(10, siege * control), 90);
});

test('leftover damage heals a tenth of the toughness per hour', () => {
  const at = new Date('2030-01-01T00:00:00Z');
  const after = (hours: number) =>
    currentDamage(50, at, new Date(at.getTime() + hours * 3_600_000), 10);
  assert.deepEqual([0, 4, 10].map(after), [50, 28, 0]);
  assert.equal(currentDamage(50, null, at, 10), 0);
});

test('the defense loses its highest upgrade first, in key order on a tie, down to 0', () => {
  const levels = { armor_plating: 3, guardian_cannon: 3, defense_drones: 2, minefield: 0 };
  const one = applySiegeDamage('station_defense', levels, levelToughness(3) + 5);
  assert.deepEqual(one, { levels: { ...levels, armor_plating: 2 }, leftover: 5 });
  assert.deepEqual(applySiegeDamage('station_defense', levels, 10_000), {
    levels: { armor_plating: 0, guardian_cannon: 0, defense_drones: 0, minefield: 0 },
    leftover: 0,
  });
});

test('integrity: more levels need more bombers and more waves', () => {
  assert.deepEqual(
    [1, 5, 10, 15, 20].map((l) => stationHull(allAt(l))),
    [140, 217, 385, 686, 1204]
  );
  assert.deepEqual(
    [1, 5, 10, 15, 20].map((l) => stationBrace(allAt(l))),
    [35, 35, 30, 25, 20]
  );
  const table = [1, 5, 10, 15, 20].map((l) => [4, 10, 20].map((b) => waves(l, b)));
  assert.deepEqual(table, [
    [4, 3, 3],
    [6, 3, 3],
    [10, 4, 4],
    [17, 7, 4],
    [34, 13, 6],
  ]);
  assert.deepEqual(
    [1, 5, 10, 15, 20].map((l) => waves(l, 100, siege)),
    [2, 2, 3, 3, 4]
  );
  assert.deepEqual(
    [5, 10, 15, 20].map((l) => waves(l, 100, control)),
    [5, 6, 7, 9]
  );
});

test('lost buildings weaken the hull: small fleets need fewer waves against a high station', () => {
  /** The bombers always aim at the highest building. */
  const wavesOnBuildings = (level: number, bombers: number) => {
    let levels: Partial<Record<BuildingKey, number>> = allAt(level);
    const leftover: Partial<Record<BuildingKey, number>> = {};
    let integrity = 100;
    let count = 0;
    while (integrity > 0) {
      integrity -= integrityWaveDamage(bombers, levels);
      const highest = buildingKeys.reduce((a, b) => ((levels[b] ?? 0) > (levels[a] ?? 0) ? b : a));
      const damage = (leftover[highest] ?? 0) + siegeDamage(bombers);
      const hit = applySiegeDamage(highest, levels, damage);
      levels = { ...levels, ...hit.levels };
      leftover[highest] = hit.leftover;
      count++;
    }
    return count;
  };
  const table = [5, 10, 20].map((l) => [4, 10, 20].map((b) => wavesOnBuildings(l, b)));
  assert.deepEqual(table, [
    [6, 3, 3],
    [10, 4, 4],
    [30, 12, 6],
  ]);
});

test('a wave with survivors costs at least 1 integrity and a beaten fleet none', () => {
  assert.equal(integrityWaveDamage(10, allAt(5)), 35);
  assert.equal(integrityWaveDamage(1, allAt(20), control), 1);
  assert.equal(integrityWaveDamage(0, allAt(5)), 0);
  assert.equal(currentIntegrity(82, new Date(0), new Date(3_600_000)), 83);
});

test('a level costs half up to the old peak and the full price above it', () => {
  assert.deepEqual(
    [6, 10, 11].map((level) => repairFactor(level, 10)),
    [0.5, 0.5, 1]
  );
});
