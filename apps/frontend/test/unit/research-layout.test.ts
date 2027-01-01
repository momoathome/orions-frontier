import { expect, test } from 'vitest';
import { researchKeys } from '@orions-frontier/shared';
import { revealedResources, unlocks } from '../../src/features/research/research-layout';

test('only the two spectral scans reveal a resource, and no unit badge takes its place', () => {
  const revealing = researchKeys
    .map((key) => [key, revealedResources(key).map((resource) => resource.key)] as const)
    .filter(([, keys]) => keys.length > 0);
  expect(revealing).toEqual([
    ['spectral_analysis', ['kyber_crystal']],
    ['deep_spectral_analysis', ['astatine']],
  ]);
  for (const [key] of revealing) expect(unlocks.has(key)).toBe(false);
});
