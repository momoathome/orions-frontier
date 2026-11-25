import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEV_WORLD_SEED, WORLD_CONFIG } from '../../src/lib/world-config.js';
import {
  generateSector,
  generateStarterPocket,
  rareResourceForSector,
} from '../../src/lib/world-gen/sector-gen.js';

const RARE = new Set(['kyber_crystal', 'astatine']);
const grid = (radius: number) =>
  Array.from({ length: (radius * 2 + 1) ** 2 }, (_, index) => ({
    sectorX: (index % (radius * 2 + 1)) - radius,
    sectorY: Math.floor(index / (radius * 2 + 1)) - radius,
  }));
const isInitial = ({ sectorX, sectorY }: { sectorX: number; sectorY: number }) =>
  Math.max(Math.abs(sectorX), Math.abs(sectorY)) <= WORLD_CONFIG.INITIAL_SECTOR_RADIUS;
const sectors = grid(10).map(({ sectorX, sectorY }) =>
  generateSector(sectorX, sectorY, DEV_WORLD_SEED)
);

test('the sector seed picks 3, 4 or 5 fields with the matching background count', () => {
  const { BACKGROUND_BY_FIELD_COUNT, ASTEROIDS_PER_FIELD } = WORLD_CONFIG.DISTRIBUTION;
  assert.deepEqual(new Set(sectors.map((sector) => sector.fieldCount)), new Set([3, 4, 5]));
  const kept = sectors.map((sector) => {
    const planned =
      sector.fieldCount * ASTEROIDS_PER_FIELD + BACKGROUND_BY_FIELD_COUNT[sector.fieldCount];
    assert.ok(sector.asteroids.length <= planned);
    return sector.asteroids.length / planned;
  });
  // Overlapping fields still crowd each other out now and then, as before the slots existed.
  kept.sort((left, right) => left - right);
  assert.ok(kept[0]! >= 0.6, `worst sector kept ${kept[0]}`);
  assert.ok(kept[Math.floor(kept.length / 2)]! >= 0.9, 'median sector keeps its asteroids');
  assert.deepEqual(generateSector(4, -2, DEV_WORLD_SEED), generateSector(4, -2, DEV_WORLD_SEED));
});

test('about a quarter of the sectors outside the start world have a rare focus by parity', () => {
  const outer = sectors.filter((sector) => !isInitial(sector));
  const focused = outer.filter((sector) => sector.rareResource !== null);
  const share = focused.length / outer.length;
  assert.ok(share >= 0.2 && share <= 0.3, `rare focus share ${share}`);

  for (const sector of sectors) {
    const resources = new Set(
      sector.asteroids.flatMap((asteroid) => asteroid.veins.map((vein) => vein.resourceKey))
    );
    const rare = [...resources].filter((resource) => RARE.has(resource));
    if (sector.rareResource === null) {
      assert.deepEqual(rare, [], `${sector.seed} has rare veins without a focus`);
    } else {
      assert.equal(sector.rareResource, rareResourceForSector(sector.sectorX, sector.sectorY));
      assert.deepEqual(rare, [sector.rareResource]);
    }
  }
});

test('the start world has no rare focus', () => {
  for (const sector of sectors.filter(isInitial)) assert.equal(sector.rareResource, null);
});

test('every sector has 6 to 8 slots that leave room for a full starter pocket', () => {
  const { WIDTH, HEIGHT, SAFE_SPAWN_RADIUS, SLOTS } = WORLD_CONFIG.SECTOR;
  const pocketClearance = WORLD_CONFIG.STARTER_POCKET.MAX_DIST + WORLD_CONFIG.ASTEROID_MIN_DISTANCE;
  const counts = new Set<number>();

  for (const sector of sectors) {
    const { spawnSlots: slots } = sector;
    counts.add(slots.length);
    assert.ok(slots.length >= SLOTS.MIN && slots.length <= SLOTS.MAX, `${sector.seed} slots`);
    assert.deepEqual(
      slots.map((slot) => slot.slotIndex),
      slots.map((_, index) => index)
    );
    const centerX = sector.sectorX * WIDTH;
    const centerY = sector.sectorY * HEIGHT;
    for (const slot of slots) {
      assert.ok(Math.abs(slot.x - centerX) <= WIDTH / 2 - SAFE_SPAWN_RADIUS);
      assert.ok(Math.abs(slot.y - centerY) <= HEIGHT / 2 - SAFE_SPAWN_RADIUS);
      const distances = sector.asteroids.map((rock) =>
        Math.hypot(rock.x - slot.x, rock.y - slot.y)
      );
      assert.ok(Math.min(...distances) >= pocketClearance, `${sector.seed} slot ${slot.slotIndex}`);
      assert.ok(
        Math.min(...distances) <= 1_500,
        `${sector.seed} slot ${slot.slotIndex} is far from rocks`
      );
      assert.equal(generateStarterPocket(slot, sector.seed).length, 5);
      for (const other of slots) {
        if (other === slot) continue;
        assert.ok(Math.hypot(other.x - slot.x, other.y - slot.y) >= SAFE_SPAWN_RADIUS * 2);
      }
    }
  }
  assert.ok(counts.size > 1, 'the slot count varies between sectors');
});
