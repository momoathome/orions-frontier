import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resources as gameResources, spacecrafts } from '@orions-frontier/game-config';
import type { ResourceKey } from '@orions-frontier/shared';
import { calculateMiningCycle } from '../../src/lib/mining-cycle.js';
import { calcDistance } from '../../src/lib/travel.js';
import { DEV_WORLD_SEED, WORLD_CONFIG } from '../../src/lib/world-config.js';
import { buildAsteroid } from '../../src/lib/world-gen/asteroid-gen.js';
import { SeededRng } from '../../src/lib/world-gen/rng.js';
import {
  generateSector,
  generateStarterPocket,
  generateCornerField,
} from '../../src/lib/world-gen/sector-gen.js';

const isRareResource = (resourceKey: ResourceKey): boolean =>
  gameResources[resourceKey].rarity === 'rare';

test('generates one finite resource budget distributed across all veins', () => {
  const asteroid = buildAsteroid(
    0,
    0,
    'carbon',
    [
      { resource: 'titanium', weight: 1 },
      { resource: 'hydrogenium', weight: 1 },
    ],
    new SeededRng('finite-reserve-test'),
    { small: 1, medium: 0, large: 0, massive: 0 }
  );

  const total = asteroid.veins.reduce((sum, vein) => sum + vein.remainingAmount, 0);
  const range = WORLD_CONFIG.ASTEROID_RESOURCE_AMOUNT.small;

  assert.ok(total >= range.min && total <= range.max);
  assert.ok(asteroid.veins.every((vein) => vein.remainingAmount > 0));
});

test('generates the same valid sector for the same seed', () => {
  const first = generateSector(0, 0, DEV_WORLD_SEED);
  const second = generateSector(0, 0, DEV_WORLD_SEED);
  assert.deepEqual(first, second);

  const halfWidth = WORLD_CONFIG.SECTOR.WIDTH / 2;
  const halfHeight = WORLD_CONFIG.SECTOR.HEIGHT / 2;
  for (const asteroid of first.asteroids) {
    assert.ok(asteroid.x >= -halfWidth && asteroid.x < halfWidth);
    assert.ok(asteroid.y >= -halfHeight && asteroid.y < halfHeight);
    assert.ok(asteroid.veins.every((vein) => vein.remainingAmount > 0));
    // Wrecks have their own amounts, checked in sector-gen.test.ts.
    if (asteroid.kind !== 'asteroid') continue;
    const total = asteroid.veins.reduce((sum, vein) => sum + vein.remainingAmount, 0);
    const range = WORLD_CONFIG.ASTEROID_RESOURCE_AMOUNT[asteroid.size];
    assert.ok(total >= range.min && total <= range.max);
  }

  for (let left = 0; left < first.asteroids.length; left += 1) {
    for (let right = left + 1; right < first.asteroids.length; right += 1) {
      const a = first.asteroids[left]!;
      const b = first.asteroids[right]!;
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= WORLD_CONFIG.ASTEROID_MIN_DISTANCE);
    }
  }
});

test('sectors are dense and hold most of their reserve in large and massive asteroids', () => {
  // Seed v8: ~70 %; small and medium stay starter-sized.
  const sector = generateSector(0, 0, DEV_WORLD_SEED);
  const reserve = (asteroids: typeof sector.asteroids) =>
    asteroids.reduce(
      (sum, asteroid) =>
        sum + asteroid.veins.reduce((veins, vein) => veins + vein.remainingAmount, 0),
      0
    );
  const big = sector.asteroids.filter(
    (asteroid) => asteroid.size === 'large' || asteroid.size === 'massive'
  );

  assert.ok(sector.asteroids.length >= 50);
  assert.ok(reserve(big) / reserve(sector.asteroids) >= 0.6);
});

test('starter pocket is separate and guarantees all three core resources', () => {
  const sector = generateSector(0, 0, DEV_WORLD_SEED);
  const pocket = generateStarterPocket(sector.spawnSlots[0]!, sector.seed);
  assert.equal(pocket.length, 5);
  assert.deepEqual(pocket.map((asteroid) => asteroid.veins[0]!.resourceKey).sort(), [
    'carbon',
    'carbon',
    'hydrogenium',
    'titanium',
    'titanium',
  ]);
});

test('corner fields do not contain massive rare deposits', () => {
  for (let corner = -5; corner <= 5; corner += 1) {
    for (const asteroid of generateCornerField(corner, -corner * 2, DEV_WORLD_SEED)) {
      assert.notEqual(asteroid.size, 'massive');
      assert.ok(isRareResource(asteroid.veins[0]!.resourceKey));
    }
  }
});

test('massive asteroids keep rare resources out of primary and secondary veins', () => {
  const massiveOnly = { small: 0, medium: 0, large: 0, massive: 1 };
  const pool: { resource: ResourceKey; weight: number }[] = [
    { resource: 'carbon', weight: 1 },
    { resource: 'titanium', weight: 1 },
    { resource: 'hydrogenium', weight: 1 },
    { resource: 'kyber_crystal', weight: 100 },
    { resource: 'astatine', weight: 100 },
  ];
  const asteroids = [
    buildAsteroid(0, 0, 'astatine', pool, new SeededRng('massive-rare-primary'), massiveOnly),
    buildAsteroid(0, 0, 'carbon', pool, new SeededRng('massive-rare-secondary'), massiveOnly),
  ];

  for (const asteroid of asteroids) {
    assert.equal(asteroid.size, 'massive');
    assert.ok(
      asteroid.veins
        .filter((vein) => vein.veinType !== 'trace')
        .every((vein) => !isRareResource(vein.resourceKey))
    );
  }
});

test('starter miners make substantial trips and deplete small asteroids within hours', () => {
  const mole = spacecrafts.find((spacecraft) => spacecraft.key === 'mole')!;
  const sector = generateSector(0, 0, DEV_WORLD_SEED);
  const pockets = sector.spawnSlots.flatMap((slot) =>
    generateStarterPocket(slot, sector.seed).map((asteroid) => ({ slot, asteroid }))
  );

  const cycles = pockets.map(({ slot, asteroid }) => {
    const remainingAmount = asteroid.veins.reduce((sum, vein) => sum + vein.remainingAmount, 0);
    return {
      size: asteroid.size,
      estimate: calculateMiningCycle({
        distance: calcDistance(slot, asteroid),
        speed: mole.speed,
        miningRate: mole.miningRate,
        cargoCapacity: mole.cargo,
        minerCount: 3,
        remainingAmount,
      }),
    };
  });
  const travelMinutes = cycles.map(({ estimate }) => estimate.oneWayTravelHours * 60);
  const roundTripMinutes = cycles.map(({ estimate }) => estimate.roundTripHours * 60);
  const smallDepletionHours = cycles
    .filter(({ size }) => size === 'small')
    .map(({ estimate }) => estimate.estimatedDepletionHours);

  assert.ok(Math.min(...travelMinutes) >= 1.5);
  assert.ok(Math.max(...travelMinutes) <= 4.2);
  assert.ok(Math.min(...roundTripMinutes) >= 12);
  assert.ok(Math.max(...roundTripMinutes) <= 19);
  assert.ok(Math.min(...smallDepletionHours) >= 2);
  // Seed v8: the slowest small pocket asteroid runs dry after ~4.56 h.
  assert.ok(Math.max(...smallDepletionHours) <= 4.6);

  const totalReserve = [...sector.asteroids, ...pockets.map(({ asteroid }) => asteroid)].reduce(
    (sum, asteroid) =>
      sum + asteroid.veins.reduce((veinSum, vein) => veinSum + vein.remainingAmount, 0),
    0
  );
  const referenceDeliveryPerHour = calculateMiningCycle({
    distance: (mole.speed * WORLD_CONFIG.TRAVEL_SPEED_FACTOR) / 12,
    speed: mole.speed,
    miningRate: mole.miningRate,
    cargoCapacity: mole.cargo,
    minerCount: 1,
    remainingAmount: 10_000,
  }).totalDeliveryPerHour;
  const fullSectorRunwayDays =
    totalReserve / (sector.spawnSlots.length * 3 * referenceDeliveryPerHour * 24);

  // Each new station's starter pocket keeps its three starting Moles busy for about a day.
  const pocketReserves = sector.spawnSlots.map((slot) =>
    generateStarterPocket(slot, sector.seed).reduce(
      (sum, asteroid) =>
        sum + asteroid.veins.reduce((veinSum, vein) => veinSum + vein.remainingAmount, 0),
      0
    )
  );
  const starterRunwayHours = pocketReserves.map(
    (reserve) => reserve / (3 * referenceDeliveryPerHour)
  );
  // Seed v8: ~80 days with three Moles per station; a midgame station mines many times that.
  assert.ok(fullSectorRunwayDays >= 60);
  assert.ok(fullSectorRunwayDays <= 400);
  assert.ok(Math.min(...starterRunwayHours) >= 24);
  assert.ok(Math.max(...starterRunwayHours) <= 72);
});
