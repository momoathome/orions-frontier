import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEV_WORLD_SEED, WORLD_CONFIG } from '../../src/lib/world-config.js';
import {
  generateSector,
  generateStarterPocket,
  generateCornerField,
  rareResourceForCorner,
} from '../../src/lib/world-gen/sector-gen.js';

const RARE = new Set(['kyber_crystal', 'astatine']);
const grid = (radius: number) =>
  Array.from({ length: (radius * 2 + 1) ** 2 }, (_, index) => ({
    sectorX: (index % (radius * 2 + 1)) - radius,
    sectorY: Math.floor(index / (radius * 2 + 1)) - radius,
  }));
const sectors = grid(10).map(({ sectorX, sectorY }) =>
  generateSector(sectorX, sectorY, DEV_WORLD_SEED)
);

const hasLandmark = (sector: (typeof sectors)[number]) =>
  sector.asteroids.some(
    (asteroid) => asteroid.kind === 'ruin' || asteroid.kind === 'megastructure'
  );

test('the sector seed picks 6, 7 or 8 fields with the matching background count', () => {
  const { BACKGROUND_BY_FIELD_COUNT, ASTEROIDS_PER_FIELD, FIELD_COUNTS } =
    WORLD_CONFIG.DISTRIBUTION;
  // A landmark clears or thins its sector; its own test covers those.
  const plain = sectors.filter((sector) => !hasLandmark(sector));
  assert.deepEqual(new Set(plain.map((sector) => sector.fieldCount)), new Set(FIELD_COUNTS));
  const background: Record<number, number> = BACKGROUND_BY_FIELD_COUNT;
  const kept = plain.map((sector) => {
    const planned = sector.fieldCount * ASTEROIDS_PER_FIELD + (background[sector.fieldCount] ?? 0);
    const own = sector.asteroids.filter(
      (asteroid) =>
        asteroid.kind === 'asteroid' &&
        asteroid.size !== 'massive' &&
        !RARE.has(asteroid.veins[0]!.resourceKey)
    );
    assert.ok(own.length <= planned);
    return own.length / planned;
  });
  // Overlapping fields still crowd each other out now and then, as before the slots existed.
  kept.sort((left, right) => left - right);
  assert.ok(kept[0]! >= 0.55, `worst sector kept ${kept[0]}`);
  // The clearance around every slot takes a little more (seed v8: median 0.85).
  assert.ok(kept[Math.floor(kept.length / 2)]! >= 0.8, 'median sector keeps its asteroids');
  assert.deepEqual(generateSector(4, -2, DEV_WORLD_SEED), generateSector(4, -2, DEV_WORLD_SEED));
});

test('every sector, the start world included, has corner Kyber and Astatine; elsewhere rare lies only in side veins and slot rocks', () => {
  const { WIDTH, HEIGHT } = WORLD_CONFIG.SECTOR;
  for (const sector of sectors) {
    const rare = sector.asteroids.filter(
      (asteroid) =>
        asteroid.kind === 'asteroid' && asteroid.veins.some((vein) => RARE.has(vein.resourceKey))
    );
    const primaries = new Set(rare.map((asteroid) => asteroid.veins[0]!.resourceKey));
    assert.ok(primaries.has('kyber_crystal'), `${sector.seed} has no Kyber`);
    assert.ok(primaries.has('astatine'), `${sector.seed} has no Astatine`);
    for (const asteroid of rare) {
      // The nearest corner decides the resource; no other rare resource is mixed in.
      const cornerX = Math.round(asteroid.x / WIDTH + 0.5);
      const cornerY = Math.round(asteroid.y / HEIGHT + 0.5);
      const resource = rareResourceForCorner(cornerX, cornerY);
      const cornerDistance = Math.hypot(
        asteroid.x - (cornerX - 0.5) * WIDTH,
        asteroid.y - (cornerY - 0.5) * HEIGHT
      );
      if (!RARE.has(asteroid.veins[0]!.resourceKey)) continue; // field rock with a rare side vein
      if (cornerDistance > WORLD_CONFIG.CORNER_FIELD.RADIUS) {
        // The rare rocks a slot is guaranteed when too little lies near it.
        assert.equal(asteroid.size, 'medium');
        continue;
      }
      assert.equal(asteroid.veins[0]!.resourceKey, resource);
      for (const vein of asteroid.veins) {
        assert.ok(!RARE.has(vein.resourceKey) || vein.resourceKey === resource);
      }
    }
  }
});

test('the four sectors at a corner share one field without gaps or duplicates', () => {
  const corner = generateCornerField(1, 0, DEV_WORLD_SEED);
  const quarters = [
    [1, 0],
    [0, 0],
    [1, -1],
    [0, -1],
  ].flatMap(([sectorX, sectorY]) =>
    generateSector(sectorX!, sectorY!, DEV_WORLD_SEED).asteroids.filter((asteroid) =>
      corner.some((rock) => rock.x === asteroid.x && rock.y === asteroid.y)
    )
  );
  const { MIN, MAX } = WORLD_CONFIG.CORNER_FIELD.ASTEROIDS;
  const counts = Array.from(
    { length: 40 },
    (_, index) => generateCornerField(index, -index, DEV_WORLD_SEED).length
  );
  assert.ok(counts.every((count) => count >= MIN && count <= MAX));
  assert.ok(new Set(counts).size >= 4, 'the corner field size varies');
  assert.deepEqual(
    quarters.map((rock) => `${rock.x}:${rock.y}`).sort(),
    corner.map((rock) => `${rock.x}:${rock.y}`).sort()
  );
});

test('every sector has 6 to 9 slots that leave room for a full starter pocket', () => {
  const { WIDTH, HEIGHT, SAFE_SPAWN_RADIUS, SLOTS, SLOT_SPACING } = WORLD_CONFIG.SECTOR;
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
        Math.min(...distances) <= 2_000,
        `${sector.seed} slot ${slot.slotIndex} is far from rocks`
      );
      assert.equal(generateStarterPocket(slot, sector.seed).length, 5);
      for (const other of slots) {
        if (other === slot) continue;
        assert.ok(Math.hypot(other.x - slot.x, other.y - slot.y) >= SLOT_SPACING);
      }
    }
  }
  assert.ok(counts.size > 1, 'the slot count varies between sectors');
});

test('every slot has at least the minimum Kyber and Astatine in its own sector within reach', () => {
  const { SLOT_RARE_RADIUS, SLOT_RARE_MIN } = WORLD_CONFIG;
  for (const sector of sectors) {
    for (const slot of sector.spawnSlots) {
      for (const [resource, minimum] of Object.entries(SLOT_RARE_MIN)) {
        const amount = sector.asteroids
          .filter(
            (rock) =>
              rock.kind === 'asteroid' &&
              Math.hypot(rock.x - slot.x, rock.y - slot.y) <= SLOT_RARE_RADIUS
          )
          .flatMap((rock) => rock.veins)
          .filter((vein) => vein.resourceKey === resource)
          .reduce((sum, vein) => sum + vein.remainingAmount, 0);
        assert.ok(
          amount >= minimum,
          `${sector.seed} slot ${slot.slotIndex} has ${amount} ${resource}`
        );
      }
    }
  }
});

test('one star per 2×2 block, inside its sector and clear of every slot', () => {
  const { MAX_DIST } = WORLD_CONFIG.STARTER_POCKET;
  const { WIDTH, HEIGHT } = WORLD_CONFIG.SECTOR;
  const classes = new Set<string>();
  const starsPerBlock = new Map<string, number>();
  for (const sector of sectors) {
    const { star } = sector.features;
    const block = `${Math.floor(sector.sectorX / 2)},${Math.floor(sector.sectorY / 2)}`;
    starsPerBlock.set(block, (starsPerBlock.get(block) ?? 0) + Number(Boolean(star)));
    if (!star) continue;
    classes.add(star.starClass);
    assert.ok(
      Math.abs(star.x - sector.sectorX * WIDTH) + star.radius <= WIDTH / 2 &&
        Math.abs(star.y - sector.sectorY * HEIGHT) + star.radius <= HEIGHT / 2,
      `${sector.seed} star leaves the sector`
    );
    for (const rock of sector.asteroids) {
      assert.ok(
        Math.hypot(rock.x - star.x, rock.y - star.y) >= star.radius,
        `${sector.seed} asteroid lies on the star`
      );
    }
    for (const slot of sector.spawnSlots) {
      assert.ok(
        Math.hypot(slot.x - star.x, slot.y - star.y) >= MAX_DIST + star.radius,
        `${sector.seed} star covers slot ${slot.slotIndex}`
      );
    }
  }
  // Blocks fully inside the -10..10 grid span block coordinates -5..4.
  for (const [block, stars] of starsPerBlock) {
    const [blockX = 0, blockY = 0] = block.split(',').map(Number);
    if (Math.max(Math.abs(blockX + 0.5), Math.abs(blockY + 0.5)) <= 4.5) {
      assert.equal(stars, 1, `block ${block}`);
    }
  }
  assert.deepEqual(classes, new Set(['red', 'orange', 'yellow', 'white', 'blue']));
  assert.deepEqual(
    generateSector(3, -2, DEV_WORLD_SEED).features,
    sectors.find((sector) => sector.sectorX === 3 && sector.sectorY === -2)?.features
  );
});

const wrecksOf = (sector: (typeof sectors)[number], kind: string) =>
  sector.asteroids.filter((asteroid) => asteroid.kind === kind);
const inStartingWorld = (sector: (typeof sectors)[number]) =>
  Math.max(Math.abs(sector.sectorX), Math.abs(sector.sectorY)) <=
  WORLD_CONFIG.INITIAL_SECTOR_RADIUS;
const total = (asteroid: (typeof sectors)[number]['asteroids'][number]) =>
  asteroid.veins.reduce((sum, vein) => sum + vein.remainingAmount, 0);

test('0–4 freighters per sector, sized and classed by weight, the starting world included', () => {
  const { FREIGHTER_SIZES } = WORLD_CONFIG.WRECKS;
  const counts = new Set<number>();
  const classes = { normal: 0, rare: 0, very_rare: 0 };
  for (const sector of sectors) {
    const freighters = wrecksOf(sector, 'freighter');
    counts.add(freighters.length);
    for (const freighter of freighters) {
      const range = FREIGHTER_SIZES.find((entry) => entry.size === freighter.size)!.amount;
      assert.ok(total(freighter) >= range.min && total(freighter) <= range.max);
      assert.ok(freighter.veins.every((vein) => vein.remainingAmount > 0));
      const rare = freighter.veins.filter((vein) => RARE.has(vein.resourceKey)).length;
      const freighterClass =
        rare === 0 ? 'normal' : rare === freighter.veins.length ? 'very_rare' : 'rare';
      // Normal holds all three base resources; rare always lacks one of them.
      assert.equal(
        freighter.veins.length - rare,
        { normal: 3, rare: 2, very_rare: 0 }[freighterClass]
      );
      classes[freighterClass] += 1;
      for (const slot of sector.spawnSlots) {
        assert.ok(
          Math.hypot(slot.x - freighter.x, slot.y - freighter.y) >=
            WORLD_CONFIG.SECTOR.SAFE_SPAWN_RADIUS
        );
      }
    }
  }
  assert.deepEqual(counts, new Set([0, 1, 2, 3, 4]));
  const all = classes.normal + classes.rare + classes.very_rare;
  assert.ok(Math.abs(classes.normal / all - 0.7) < 0.06, JSON.stringify(classes));
  assert.ok(Math.abs(classes.rare / all - 0.25) < 0.06, JSON.stringify(classes));
  assert.ok(classes.very_rare > 0, JSON.stringify(classes));
});

test('ruins clear their surroundings and the megastructure thins its sector, never both', () => {
  const { RUIN, MEGASTRUCTURE, LANDMARK_RARE_SHARE } = WORLD_CONFIG.WRECKS;
  const outside = sectors.filter((sector) => !inStartingWorld(sector));
  let ruins = 0;
  let megastructures = 0;
  for (const sector of sectors) {
    const landmarks = [...wrecksOf(sector, 'ruin'), ...wrecksOf(sector, 'megastructure')];
    assert.ok(landmarks.length <= 1, sector.seed);
    const [landmark] = landmarks;
    if (!landmark) continue;
    assert.ok(!inStartingWorld(sector), `${sector.seed} has a landmark in the starting world`);
    const config = landmark.kind === 'ruin' ? RUIN : MEGASTRUCTURE;
    if (landmark.kind === 'ruin') ruins += 1;
    else megastructures += 1;
    assert.ok(total(landmark) >= config.AMOUNT.min && total(landmark) <= config.AMOUNT.max);
    const rareShare =
      landmark.veins
        .filter((vein) => RARE.has(vein.resourceKey))
        .reduce((sum, vein) => sum + vein.remainingAmount, 0) / total(landmark);
    assert.ok(Math.abs(rareShare - LANDMARK_RARE_SHARE) < 0.01);
    for (const rock of sector.asteroids) {
      if (rock === landmark) continue;
      assert.ok(
        Math.hypot(rock.x - landmark.x, rock.y - landmark.y) >= config.CLEAR_RADIUS,
        `${sector.seed} ${rock.kind} inside the ${landmark.kind} clearing`
      );
    }
    for (const slot of sector.spawnSlots) {
      assert.ok(
        Math.hypot(slot.x - landmark.x, slot.y - landmark.y) >=
          config.CLEAR_RADIUS + WORLD_CONFIG.SECTOR.SAFE_SPAWN_RADIUS,
        `${sector.seed} slot ${slot.slotIndex} reaches into the clearing`
      );
    }
    if (landmark.kind === 'megastructure') {
      assert.ok(sector.fieldCount <= 3, sector.seed);
      assert.ok(wrecksOf(sector, 'asteroid').length < 130, `${sector.seed} is not thinned out`);
    }
  }
  assert.ok(Math.abs(ruins / outside.length - RUIN.CHANCE) < 0.03, `${ruins} ruins`);
  assert.ok(megastructures >= 1, 'no megastructure in the test grid');
});

test('field asteroids grow with the distance to the nearest slot', () => {
  const [near] = WORLD_CONFIG.FIELD_SIZE_BY_DISTANCE;
  for (const sector of sectors) {
    for (const rock of sector.asteroids) {
      // Corner clouds keep their own size mix.
      if (rock.kind !== 'asteroid' || rock.size !== 'large') continue;
      if (RARE.has(rock.veins[0]!.resourceKey)) continue;
      const nearest = Math.min(
        ...sector.spawnSlots.map((slot) => Math.hypot(slot.x - rock.x, slot.y - rock.y))
      );
      assert.ok(nearest >= near.upTo, `${sector.seed} large rock at ${nearest}`);
    }
  }
});

test('massive asteroids stand alone, far from slots and from each other', () => {
  const { MIN_SLOT_DISTANCE, CLEAR_RADIUS, SPACING } = WORLD_CONFIG.MASSIVE;
  const massives = sectors.flatMap((sector) =>
    sector.asteroids
      .filter((rock) => rock.kind === 'asteroid' && rock.size === 'massive')
      .map((rock) => ({ rock, sector }))
  );
  assert.ok(massives.length >= sectors.length, `${massives.length} massives`);
  for (const { rock, sector } of massives) {
    for (const slot of sector.spawnSlots) {
      assert.ok(Math.hypot(slot.x - rock.x, slot.y - rock.y) >= MIN_SLOT_DISTANCE);
    }
    for (const other of sector.asteroids) {
      if (other === rock) continue;
      assert.ok(
        Math.hypot(other.x - rock.x, other.y - rock.y) >= CLEAR_RADIUS,
        `${sector.seed} ${other.kind} next to a massive`
      );
    }
  }
  // Neighbors across a sector border keep the spacing too.
  for (const { rock } of massives) {
    for (const { rock: other } of massives) {
      if (other === rock) continue;
      assert.ok(Math.hypot(other.x - rock.x, other.y - rock.y) >= SPACING);
    }
  }
});
