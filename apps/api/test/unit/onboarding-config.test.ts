import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSpacecraft, ONBOARDING_MISSIONS } from '@orions-frontier/game-config';
import { onboardingMissionKeys } from '@orions-frontier/shared';

test('onboarding missions follow the shared key order with ordered chapters and real rewards', () => {
  assert.deepEqual(
    ONBOARDING_MISSIONS.map((mission) => mission.key),
    [...onboardingMissionKeys]
  );
  ONBOARDING_MISSIONS.forEach((mission, index) => {
    const previous = ONBOARDING_MISSIONS[index - 1];
    assert.ok(!previous || previous.chapter <= mission.chapter, `${mission.key} chapter order`);
    assert.ok(mission.reward.resources.length > 0, `${mission.key} pays resources`);
    assert.ok(mission.reward.resources.every((cost) => cost.amount > 0));
    const craft = mission.reward.spacecraft;
    if (craft) assert.ok(getSpacecraft(craft.key) && craft.amount > 0, `${mission.key} craft`);
  });
});
