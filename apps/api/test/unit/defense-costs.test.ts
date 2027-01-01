import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateDefenseUpgradeCost, defenseUpgrades } from '@orions-frontier/game-config';
import type { DefenseUpgradeKey } from '@orions-frontier/shared';

const astatine = (key: DefenseUpgradeKey, level: number) =>
  calculateDefenseUpgradeCost(key, level).find((cost) => cost.resourceKey === 'astatine')?.amount ??
  0;

test('every defense costs Astatine in its late levels, never in its early ones', () => {
  for (const { key, maxLevel } of defenseUpgrades) {
    assert.equal(astatine(key, 6), 0, key);
    assert.ok(astatine(key, maxLevel) > 0, key);
  }
  assert.deepEqual([astatine('minefield', 7), astatine('minefield', 8)], [0, 80]);
  assert.deepEqual([astatine('defense_drones', 9), astatine('defense_drones', 10)], [0, 60]);
});
