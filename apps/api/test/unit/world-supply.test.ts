import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEV_WORLD_SEED, WORLD_CONFIG } from '../../src/lib/world-config.js';
import { measureSupply } from '../../src/lib/world-gen/supply.js';

// Target A (docs/resource-supply-plan.md): a fully settled home sector carries every station to
// buildings and defense 12 and research Tier 1–3: ~1.33 M, 41k of it Kyber.
test('the starting world carries a full sector of stations to target A', () => {
  const supply = measureSupply(DEV_WORLD_SEED);
  assert.ok(supply.slotMedian >= 1_200_000, JSON.stringify(supply));
  assert.ok(supply.slotMin >= 500_000, JSON.stringify(supply));
  assert.ok(supply.rareShare > 0.06, JSON.stringify(supply));
  assert.ok(supply.kyberMedian >= 41_000, JSON.stringify(supply));
  assert.ok(
    supply.kyberNearMin >= WORLD_CONFIG.SLOT_RARE_MIN.kyber_crystal,
    JSON.stringify(supply)
  );
});
