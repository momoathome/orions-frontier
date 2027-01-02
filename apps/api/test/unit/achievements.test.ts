import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  achievementGoal,
  ACHIEVEMENTS,
  achievementTitle,
  buildings,
  defenseUpgrades,
  ONBOARDING_MISSIONS,
  researchDefinitions,
  type AchievementDefinition,
} from '@orions-frontier/game-config';
import { achievementKeys, counterKeys, required } from '@orions-frontier/shared';
import type {
  CombatResolvedEvent,
  MiningDeliveryCompletedEvent,
} from '../../src/lib/completion-events.js';
import { mergeChanges, reachedTiers } from '../../src/services/achievements/achievements.js';
import { builtShipsProgress, progressOf } from '../../src/services/achievements/progress.js';

const definition = (key: string): AchievementDefinition =>
  required(
    ACHIEVEMENTS.find((achievement) => achievement.key === key),
    key
  );
const top = (key: string) => definition(key).tiers.at(-1);

test('every achievement is defined once, rises in five tiers and uses every counter', () => {
  assert.deepEqual(
    ACHIEVEMENTS.map(({ key }) => key),
    [...achievementKeys]
  );
  for (const { key, category, tiers } of ACHIEVEMENTS) {
    assert.equal(tiers.length, category === 'Feats' ? 1 : 5, key);
    assert.ok(
      tiers.every((target, index) => target > (tiers[index - 1] ?? 0)),
      key
    );
  }
  const used = new Set(ACHIEVEMENTS.flatMap(({ counters }) => counters));
  assert.deepEqual(
    counterKeys.filter((key) => !used.has(key)),
    []
  );
});

test('the highest tiers with a natural limit stay reachable', () => {
  const level = (key: string) =>
    required(
      buildings.find((building) => building.key === key),
      key
    ).maxLevel;
  assert.equal(top('reactor_heart'), level('core'));
  assert.equal(top('deep_vaults'), level('warehouse'));
  assert.equal(top('watchful_eye'), level('scanner'));
  assert.equal(
    top('curious_mind'),
    researchDefinitions.reduce((sum, { maxLevel }) => sum + maxLevel, 0)
  );
  assert.equal(top('briefed'), Math.max(...ONBOARDING_MISSIONS.map(({ chapter }) => chapter)));
  assert.equal(defenseUpgrades.length, 4, 'the Fortress goal names four defenses');
});

test('goals and titles fit the number', () => {
  assert.equal(achievementGoal(definition('first_strike'), 1), 'Win 1 attack');
  assert.equal(achievementGoal(definition('first_strike'), 2), 'Win 5 attacks');
  assert.equal(
    achievementGoal(definition('fuel_line'), 3),
    'Deliver 25,000 Hydrogenium to your stations'
  );
  assert.equal(achievementTitle(definition('fuel_line'), 3), 'Fuel Line III');
  assert.equal(achievementTitle(definition('payback'), 1), 'Payback');
});

test('a tier unlocks exactly at its target, several at once in one jump', () => {
  const fuel = definition('fuel_line');
  assert.deepEqual(reachedTiers(fuel, 0, 499), []);
  assert.deepEqual(reachedTiers(fuel, 499, 500), [1]);
  assert.deepEqual(reachedTiers(fuel, 500, 3_999), []);
  assert.deepEqual(reachedTiers(fuel, 0, 25_000), [1, 2, 3]);
});

test('changes merge per player and counter, in a fixed order and without zeros', () => {
  assert.deepEqual(
    mergeChanges([
      { userId: 'b', key: 'looted', amount: 5 },
      { userId: 'a', key: 'max_core', amount: 4 },
      { userId: 'a', key: 'max_core', amount: 3 },
      { userId: 'b', key: 'looted', amount: 7 },
      { userId: 'a', key: 'shipped', amount: 0 },
    ]),
    [
      { userId: 'a', key: 'max_core', amount: 4 },
      { userId: 'b', key: 'looted', amount: 12 },
    ]
  );
});

const battle: CombatResolvedEvent = {
  type: 'combat_resolved',
  eventId: 'e',
  occurredAt: new Date(0),
  userId: 'attacker',
  stationId: 's1',
  missionId: 'm',
  defenderStationId: 's2',
  defenderUserId: 'defender',
  winner: 'attacker',
  attackerAmount: 6,
  attackerLosses: 2,
  defenderLosses: 4,
  integrityDamage: 0,
  defenderIntegrity: 1_000,
  maxIntegrity: 1_000,
  payback: false,
  stationDestroyed: false,
  bombTarget: null,
  levelsLost: {},
  leftoverDamage: 0,
  targetVisibilityVerified: true,
};
const counted = (event: Partial<CombatResolvedEvent>) =>
  mergeChanges(progressOf({ ...battle, ...event })).map(
    ({ userId, key, amount }) => `${userId} ${key} ${amount}`
  );

test('a battle counts for both sides', () => {
  assert.deepEqual(counted({}), [
    'attacker attacks_won 1',
    'attacker ships_destroyed 4',
    'defender ships_destroyed 2',
  ]);
  assert.deepEqual(counted({ winner: 'defender', attackerLosses: 6, defenderLosses: 0 }), [
    'attacker fleets_lost 1',
    'defender defenses_won 1',
    'defender flawless_wins 1',
    'defender ships_destroyed 6',
  ]);
  // Turned back at an ally or a destroyed station: no battle.
  assert.deepEqual(counted({ winner: 'allied' }), []);
  assert.deepEqual(counted({ winner: 'none' }), []);
});

test('battle feats need their exact condition', () => {
  assert.deepEqual(counted({ attackerAmount: 1, attackerLosses: 0, payback: true }), [
    'attacker attacks_won 1',
    'attacker flawless_wins 1',
    'attacker lone_wins 1',
    'attacker paybacks 1',
    'attacker ships_destroyed 4',
  ]);
  const escaped = (defenderIntegrity: number, stationDestroyed = false) =>
    counted({ integrityDamage: 200, defenderIntegrity, stationDestroyed });
  assert.ok(!escaped(100).includes('defender narrow_escapes 1'));
  assert.ok(escaped(99).includes('defender narrow_escapes 1'));
  assert.ok(!escaped(0, true).includes('defender narrow_escapes 1'));
  assert.ok(escaped(0, true).includes('attacker stations_destroyed 1'));
  const small = { winner: 'defender', attackerAmount: 4, attackerLosses: 4 };
  assert.ok(!counted(small).includes('attacker fleets_lost 1'));
});

test('a delivery counts what arrived; salvage and lost cargo count apart', () => {
  const delivery: MiningDeliveryCompletedEvent = {
    type: 'mining_delivery_completed',
    eventId: 'e',
    occurredAt: new Date(0),
    userId: 'u',
    stationId: 's',
    tripId: 't',
    asteroidId: 'a',
    requested: { carbon: 100 },
    credited: { carbon: 60 },
    discarded: { carbon: 40 },
    targetVisibilityVerified: true,
    asteroidExhausted: true,
    assignmentEnded: true,
    wreckName: null,
  };
  const keys = (event: Partial<MiningDeliveryCompletedEvent>) =>
    mergeChanges(progressOf({ ...delivery, ...event })).map(
      ({ key, amount }) => `${key} ${amount}`
    );
  assert.deepEqual(keys({}), [
    'asteroids_exhausted 1',
    'mined_carbon 60',
    'mining_deliveries 1',
    'resources_lost 40',
  ]);
  assert.deepEqual(keys({ wreckName: 'Ancient Gate' }), [
    'ancient_gate_salvaged 1',
    'mined_carbon 60',
    'mining_deliveries 1',
    'resources_lost 40',
    'salvaged 60',
  ]);
  assert.deepEqual(keys({ credited: {}, discarded: { carbon: 100 } }), ['resources_lost 100']);
});

test('ships count by role', () => {
  const keys = (key: string) => builtShipsProgress('u', key, 2).map((change) => change.key);
  assert.deepEqual(keys('mole'), ['ships_built', 'miners_built']);
  assert.deepEqual(keys('merlin'), ['ships_built', 'warships_built']);
  assert.deepEqual(keys('reaper'), ['ships_built', 'warships_built', 'heavy_warships_built']);
  assert.deepEqual(keys('courier'), ['ships_built']);
});
