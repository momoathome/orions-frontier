import { ref } from 'vue';
import { expect, test } from 'vitest';
import { useBombTarget } from '../../src/features/combat/bomb-target';

test('a target is only sent with a bomber, and the choice comes back with the bombers', () => {
  const fleet = ref<Record<string, number>>({ merlin: 5 });
  const { aim, bombTarget, hasBombers } = useBombTarget(() => fleet.value);
  expect(aim.value).toEqual({});

  fleet.value = { merlin: 5, hammer: 2 };
  expect(aim.value).toEqual({ bombTarget: 'station_defense' });
  bombTarget.value = 'dock';
  expect(aim.value).toEqual({ bombTarget: 'dock' });

  // Amount at 0, the type gone after a refresh, and nothing picked at all.
  const withoutBombers: Record<string, number>[] = [{ merlin: 5, hammer: 0 }, { merlin: 5 }, {}];
  for (const without of withoutBombers) {
    fleet.value = without;
    expect(hasBombers.value).toBe(false);
    expect(aim.value).not.toHaveProperty('bombTarget');
    fleet.value = { hammer: 1 };
    expect(aim.value).toEqual({ bombTarget: 'dock' });
  }

  // Every dialog has its own choice.
  expect(useBombTarget(() => fleet.value).aim.value).toEqual({ bombTarget: 'station_defense' });
});
