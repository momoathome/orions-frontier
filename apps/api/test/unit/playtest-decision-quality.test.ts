import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addDecisionQuality,
  DecisionQualityTracker,
  emptyDecisionQuality,
  fleetLossValue,
  stationQuality,
  type PlaytestBattle,
} from '../../src/tools/playtest/decision-quality.js';

const HOUR = 3_600_000;
const start = Date.parse('2030-01-01T00:00:00.000Z');
const at = (hours: number) => new Date(start + hours * HOUR);

const station = (overrides: Partial<Parameters<typeof stationQuality>[0]> = {}) =>
  stationQuality({
    x: 0,
    y: 0,
    resources: { carbon: 2_000, titanium: 2_000, hydrogenium: 2_000 },
    storageCapacity: 10_000,
    buildings: [{ buildingKey: 'hangar', level: 1, upgradeEndsAt: null }],
    fleets: [{ spacecraftKey: 'mole', amount: 3, lockedAmount: 2 }],
    builds: [],
    research: {},
    deposits: [
      { x: 3_000, y: 0, amount: 500 },
      { x: 9_000, y: 0, amount: 700 },
    ],
    ...overrides,
  });

test('a station counts idle miners and nearby deposits', () => {
  assert.deepEqual(station(), {
    miners: 3,
    idleMiners: 1,
    solvableBottleneck: false,
    nearbyResources: 500,
  });
});

test('a full hangar is a solvable bottleneck only while the upgrade is affordable and idle', () => {
  const fleets = [{ spacecraftKey: 'merlin', amount: 25, lockedAmount: 0 }];
  assert.equal(station({ fleets }).solvableBottleneck, true);
  assert.equal(station({ fleets, resources: { carbon: 10 } }).solvableBottleneck, false);
  assert.equal(
    station({ fleets, buildings: [{ buildingKey: 'hangar', level: 1, upgradeEndsAt: at(1) }] })
      .solvableBottleneck,
    false
  );
});

test('lost ships are valued at their weighted build cost', () => {
  // Merlin: 120 Carbon at 1.0 and 80 Titanium at 1.2.
  assert.equal(fleetLossValue({ merlin: 5 }, { merlin: 3 }), 2 * (120 + 96));
});

test('raids, repeats and the reaction to an attack are measured per bot', () => {
  const battle = (hours: number, overrides: Partial<PlaytestBattle>): PlaytestBattle => ({
    attackerAlias: 'a',
    defenderAlias: 'b',
    resolvedAt: at(hours).toISOString(),
    lootValue: 100,
    lossValue: 40,
    ...overrides,
  });
  const battles = [
    battle(1, {}),
    battle(5, { lootValue: 10 }),
    battle(40, {}),
    battle(2, { attackerAlias: 'b', defenderAlias: 'a' }),
  ];
  const tracker = new DecisionQualityTracker();
  for (const [hours, resultKind] of [
    [1, 'success'],
    [3, 'success'],
    [4, 'saving'],
  ] as const) {
    tracker.consumeDecision({
      botUserId: 'a',
      decidedAt: at(hours),
      strategy: 'goal_v1',
      profile: 'warlord',
      goalStationId: null,
      activeGoalBefore: null,
      activeGoalTargetBefore: null,
      activeGoalAfter: 'fortify_station',
      activeGoalTargetAfter: null,
      completedGoalType: null,
      action: 'upgrade_defense',
      resultKind,
      reason: '',
      normalizedReason: '',
      hasProgress: resultKind === 'success',
      conflictOpportunity: null,
      onboardingChapterCompleted: null,
    });
  }
  const metrics = tracker.finalize('a', battles);
  assert.equal(metrics.raids, 3);
  assert.equal(metrics.profitableRaids, 2);
  assert.equal(metrics.raidNetValue, 210 - 120);
  assert.equal(metrics.repeatRaids, 1);
  assert.equal(metrics.attacksReceived, 1);
  assert.equal(metrics.averageAttackReactionMs, HOUR);
  assert.equal(metrics.savingShare, 1 / 3);

  const run = emptyDecisionQuality();
  addDecisionQuality(run, metrics);
  addDecisionQuality(run, new DecisionQualityTracker().finalize('b', battles));
  assert.equal(run.raids, 4);
  assert.equal(run.averageAttackReactionMs, HOUR);
});

test('bottleneck time and the worst supplied station come from the samples', () => {
  const tracker = new DecisionQualityTracker();
  const sample = { miners: 2, idleMiners: 1, solvableBottleneck: true, nearbyResources: 1_000 };
  tracker.sampleStation('one', sample, start);
  tracker.sampleStation(
    'one',
    { ...sample, solvableBottleneck: false, nearbyResources: 400 },
    start + HOUR
  );
  tracker.sampleStation('one', { ...sample, nearbyResources: 250 }, start + 2 * HOUR);
  const metrics = tracker.finalize('a', []);
  assert.equal(metrics.solvableBottleneckMs, HOUR);
  assert.equal(metrics.depositsLeftShare, 0.25);
  assert.equal(metrics.idleMinerShare, 0.5);
});
