import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onboardingMissionKeys, type OnboardingMissionKey } from '@orions-frontier/shared';
import {
  ONBOARDING_CONDITIONS,
  type OnboardingSnapshot,
} from '../../src/services/onboarding/conditions.js';

const fresh: OnboardingSnapshot = {
  assignmentResources: [],
  hasDelivery: false,
  buildingLevels: { warehouse: 1, shipyard: 1, scanner: 1, laboratory: 1 },
  research: {},
  researchStarted: false,
  spacecraft: { mole: 1 },
  inAlliance: false,
  expeditionsSent: 0,
};

const done: Record<OnboardingMissionKey, Partial<OnboardingSnapshot>> = {
  assign_miner: { assignmentResources: ['carbon'] },
  first_delivery: { hasDelivery: true },
  warehouse_2: { buildingLevels: { warehouse: 2 } },
  spread_miners: { assignmentResources: ['carbon', 'titanium'] },
  first_research: { researchStarted: true },
  shipyard_2: { buildingLevels: { shipyard: 2 } },
  scanner_3: { buildingLevels: { scanner: 3 } },
  first_defense: { research: { weapons: 1 }, spacecraft: { merlin: 1 } },
  join_alliance: { inAlliance: true },
  spectral_analysis: { research: { spectral_analysis: 1 } },
  long_range_survey: { research: { long_range_survey: 1 } },
  first_expedition: { expeditionsSent: 1 },
  colony_logistics: { research: { colony_logistics: 1 } },
};

test('every beginner mission is open on a fresh account and met by its own state', () => {
  for (const key of onboardingMissionKeys) {
    const condition = ONBOARDING_CONDITIONS[key];
    assert.equal(condition(fresh).done, false, `${key} open`);
    assert.equal(condition({ ...fresh, ...done[key] }).done, true, `${key} done`);
  }
});

test('spreading miners needs two different primary resources, not two miners', () => {
  const spread = ONBOARDING_CONDITIONS.spread_miners;
  assert.deepEqual(spread({ ...fresh, assignmentResources: ['carbon', 'carbon'] }), {
    done: false,
    progress: { current: 1, target: 2 },
  });
  assert.equal(spread({ ...fresh, assignmentResources: ['carbon', null] }).done, false);
});

test('defense needs both Weapons 1 and a Merlin', () => {
  const defense = ONBOARDING_CONDITIONS.first_defense;
  assert.equal(defense({ ...fresh, research: { weapons: 1 } }).done, false);
  assert.equal(defense({ ...fresh, spacecraft: { merlin: 2 } }).done, false);
});

test('level progress is capped at the target', () => {
  const scanner = ONBOARDING_CONDITIONS.scanner_3({ ...fresh, buildingLevels: { scanner: 5 } });
  assert.deepEqual(scanner.progress, { current: 3, target: 3 });
});
