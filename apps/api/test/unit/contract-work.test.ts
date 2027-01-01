import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ContractTarget } from '@orions-frontier/shared';
import { workToward, type ContractWork } from '../../src/services/achievements/contract-work.js';
import { overlaps } from '../../src/services/contracts/candidates.js';

const userId = 'u';
const upgrade = (key: string, level: number, stationId: string | null = 'home'): ContractWork => ({
  kind: 'level',
  userId,
  stationId,
  key,
  level,
});

test('only the levels asked for count, each at the named station', () => {
  const target: ContractTarget = {
    kind: 'building',
    stationId: 'home',
    toLevel: 6,
    upgrades: [
      { key: 'scanner', fromLevel: 3 },
      { key: 'hangar', fromLevel: 5 },
    ],
  };
  assert.equal(workToward(target, upgrade('scanner', 4)), 1);
  assert.equal(workToward(target, upgrade('hangar', 6)), 1);
  assert.equal(workToward(target, upgrade('scanner', 3)), 0);
  assert.equal(workToward(target, upgrade('hangar', 5)), 0);
  assert.equal(workToward(target, upgrade('scanner', 7)), 0);
  assert.equal(workToward(target, upgrade('core', 4)), 0);
  assert.equal(workToward(target, upgrade('scanner', 4, 'colony')), 0);
});

test('mining and ships count what was asked for and nothing else', () => {
  const mining: ContractTarget = {
    kind: 'mining',
    resourceKey: 'carbon',
    amount: 90_000,
    atCurrentPace: 60_000,
    share: 0.3,
    targetShare: 0.45,
  };
  const ships: ContractTarget = {
    kind: 'shipyard',
    stationId: 'home',
    spacecraftKey: 'mole',
    amount: 5,
  };
  const mined = { kind: 'mined', userId, resourceKey: 'carbon', amount: 700 } as const;
  const built = { kind: 'built', userId, spacecraftKey: 'mole', amount: 2 } as const;
  assert.equal(workToward(mining, mined), 700);
  assert.equal(workToward(mining, { ...mined, resourceKey: 'titanium' }), 0);
  assert.equal(workToward(mining, built), 0);
  assert.equal(workToward(ships, built), 2);
  assert.equal(workToward(ships, { ...built, spacecraftKey: 'merlin' }), 0);
});

test('two contracts overlap as soon as one upgrade would count for both', () => {
  const scanner: ContractTarget = {
    kind: 'building',
    stationId: 'home',
    toLevel: 6,
    upgrades: [{ key: 'scanner', fromLevel: 3 }],
  };
  const both: ContractTarget = {
    ...scanner,
    upgrades: [
      { key: 'core', fromLevel: 4 },
      { key: 'scanner', fromLevel: 5 },
    ],
  };
  assert.ok(overlaps(scanner, both));
  assert.ok(!overlaps(scanner, { ...both, stationId: 'colony' }));
  assert.ok(!overlaps(scanner, { kind: 'research', key: 'weapons', fromLevel: 1, toLevel: 2 }));
});
