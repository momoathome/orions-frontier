import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  calculateBuildingUpgradeCost,
  calculateStorageCapacity,
  calculateResearchCost,
  calculateResearchDuration,
  calculateResearchSlots,
  laboratoryBonus,
  defenseUpgrades,
  researchBlockers,
  researchDefinitions,
  researchModifiers,
  researchRequirements,
  spacecrafts,
} from '@orions-frontier/game-config';
import {
  buildingKeys,
  entriesOf,
  researchKeys,
  type BuildingLevels,
  type ResearchKey,
  type ResearchLevels,
  type ResourceKey,
} from '@orions-frontier/shared';

/** Every research and building level needed to research `key` up to `level`, transitively. */
function closure(
  key: ResearchKey,
  level = 1
): { research: ResearchLevels; buildings: BuildingLevels } {
  const research: ResearchLevels = {};
  const buildings: BuildingLevels = {};
  const visit = (current: ResearchKey, target: number) => {
    if ((research[current] ?? 0) >= target) return;
    research[current] = target;
    // The Laboratory caps research levels.
    buildings.laboratory = Math.max(buildings.laboratory ?? 0, target);
    const requirements = researchRequirements(current, target);
    for (const [building, needed] of entriesOf(requirements.buildings ?? {})) {
      buildings[building] = Math.max(buildings[building] ?? 0, needed);
    }
    for (const [prerequisite, needed] of entriesOf(requirements.research ?? {})) {
      visit(prerequisite, needed);
    }
  };
  visit(key, level);
  return { research, buildings };
}

function resourcesNeeded(path: ReturnType<typeof closure>): Set<ResourceKey> {
  const used = new Set<ResourceKey>();
  for (const [key, level] of entriesOf(path.research)) {
    for (let target = 1; target <= level; target++) {
      for (const cost of calculateResearchCost(key, target)) used.add(cost.resourceKey);
    }
  }
  for (const key of buildingKeys) {
    for (let target = 2; target <= (path.buildings[key] ?? 1); target++) {
      for (const cost of calculateBuildingUpgradeCost(key, target)) used.add(cost.resourceKey);
    }
  }
  return used;
}

test('research tree: keys match, prerequisites sit in the same or an earlier tier, no cycles', () => {
  assert.deepEqual(
    researchDefinitions.map((definition) => definition.key),
    [...researchKeys]
  );
  for (const definition of researchDefinitions) {
    for (const prerequisite of Object.keys(definition.requirements.research ?? {})) {
      const required = researchDefinitions.find((other) => other.key === prerequisite);
      assert.ok(required, `${definition.key} needs unknown ${prerequisite}`);
      assert.ok(required.tier <= definition.tier, `${definition.key} needs later ${prerequisite}`);
    }
    // closure() recurses through all prerequisites; a cycle would recurse forever.
    closure(definition.key, definition.maxLevel);
  }
  for (const lane of ['extraction', 'sensors', 'engineering', 'military']) {
    assert.ok(
      researchDefinitions.some((definition) => definition.lane === lane && definition.tier === 5),
      `${lane} has a Tier 5 node`
    );
  }
});

const total = (costs: { resourceKey: ResourceKey; amount: number }[]) =>
  costs
    .filter((cost) => !['kyber_crystal', 'astatine'].includes(cost.resourceKey))
    .reduce((sum, cost) => sum + cost.amount, 0);

test('research cost: tier price × weight × growth, split by the lane profile', () => {
  // Military pays 25 / 50 / 25 of the Tier 1 price of 600.
  assert.deepEqual(calculateResearchCost('weapons', 1), [
    { resourceKey: 'carbon', amount: 150 },
    { resourceKey: 'titanium', amount: 300 },
    { resourceKey: 'hydrogenium', amount: 150 },
  ]);
  // Tier 1–3 stat lines grow ×1.8 per level, Tier 4–5 lines by √2.
  assert.equal(total(calculateResearchCost('weapons', 5)), 6_290);
  assert.equal(total(calculateResearchCost('deep_core_drilling', 5)), 224_000);
  // Weights: Colony Logistics and Research Network 2, Warp Drive 1.25 (Tier 4), Linked Alliance
  // Scanner and Frontier Charter 0.5.
  assert.equal(total(calculateResearchCost('colony_logistics', 1)), 20_000);
  assert.equal(total(calculateResearchCost('research_network', 1)), 20_000);
  assert.equal(total(calculateResearchCost('warp_drive', 1)), 70_000);
  assert.equal(total(calculateResearchCost('linked_alliance_scanner', 1)), 5_000);
  // Frontier Charter: Tier 5 stat line at weight 0.5, ×√2 per level up to level 8.
  assert.equal(total(calculateResearchCost('frontier_charter', 1)), 112_000);
  assert.equal(total(calculateResearchCost('frontier_charter', 8)), 1_267_140);
  assert.deepEqual(
    calculateResearchCost('parallel_construction', 2).map((cost) => cost.amount),
    [27_000, 24_000, 9_000]
  );
  // Parallel Shipyards: Tier 2, weight 1.5, level II costs 4×.
  assert.equal(total(calculateResearchCost('parallel_shipyards', 2)), 14_400);
  // Tier 3 needs no rare resource, Tier 4 adds 10 % Kyber, Tier 5 also 5 % Astatine.
  assert.equal(calculateResearchCost('colony_logistics', 1).length, 3);
  assert.deepEqual(calculateResearchCost('fleet_coordination', 1).slice(3), [
    { resourceKey: 'kyber_crystal', amount: 5_600 },
  ]);
  assert.deepEqual(calculateResearchCost('siege_doctrine', 1).slice(3), [
    { resourceKey: 'kyber_crystal', amount: 22_400 },
    { resourceKey: 'astatine', amount: 11_200 },
  ]);
});

test('research duration grows ×1.5 per level, every Laboratory level takes 4 % off', () => {
  assert.equal(calculateResearchDuration('weapons', 1, [1]), 600);
  assert.equal(calculateResearchDuration('weapons', 2, [1]), 900);
  // Laboratory 11 takes 40 % off.
  assert.equal(calculateResearchDuration('weapons', 1, [11]), 360);
  assert.equal(calculateResearchDuration('frontier_charter', 1, [11]), 25_920);
});

test('the highest laboratory counts fully, every other one at half and from level 8 as a slot', () => {
  assert.deepEqual(laboratoryBonus([]), { speed: 0, slots: 0 });
  assert.deepEqual(laboratoryBonus([11]), { speed: 40, slots: 0 });
  // 7 → 6 levels × 2 %, 8 → 7 × 2 % and a slot; the order of stations does not matter.
  assert.deepEqual(laboratoryBonus([7, 11, 8]), { speed: 40 + 12 + 14, slots: 1 });
  assert.deepEqual(laboratoryBonus([20, 20, 20, 20, 20]), { speed: 85, slots: 4 });
  assert.equal(calculateResearchSlots({ research_network: 1 }, [20, 8, 8, 5]), 4);
});

test('researches with several levels start shorter in Tier 2, 4 and 5', () => {
  assert.equal(calculateResearchDuration('spectral_analysis', 1, [1]), 30 * 60);
  assert.equal(calculateResearchDuration('hardened_storage', 1, [1]), 20 * 60);
  assert.equal(calculateResearchDuration('auto_reroute', 1, [1]), 180 * 60);
  assert.equal(calculateResearchDuration('warp_drive', 1, [1]), 580 * 60);
  assert.equal(calculateResearchDuration('deep_core_drilling', 1, [1]), 6 * 3_600);
  assert.equal(calculateResearchDuration('frontier_charter', 1, [1]), 12 * 3_600);
});

test('every research bill fits a warehouse: up to Tier 4 level 10, the rest the endgame level 14', () => {
  for (const definition of researchDefinitions) {
    const warehouse = definition.tier <= 4 ? 10 : 14;
    for (let level = 1; level <= definition.maxLevel; level++) {
      for (const cost of calculateResearchCost(definition.key, level)) {
        assert.ok(
          cost.amount <= calculateStorageCapacity(warehouse),
          `${definition.key} ${level}: ${cost.amount} ${cost.resourceKey} > Warehouse ${warehouse}`
        );
      }
    }
  }
});

test('research blockers report tier gate, prerequisites, lab cap and max level', () => {
  assert.deepEqual(researchBlockers('weapons', {}, { laboratory: 1 }), []);
  assert.deepEqual(researchBlockers('weapons', { weapons: 1 }, { laboratory: 1 }), [
    { type: 'lab_cap', level: 2, current: 1 },
  ]);
  assert.deepEqual(researchBlockers('spectral_analysis', { sensor_arrays: 1 }, { laboratory: 2 }), [
    { type: 'building', key: 'scanner', level: 5, current: 0 },
    { type: 'building', key: 'laboratory', level: 3, current: 2 },
  ]);
  assert.deepEqual(
    researchBlockers(
      'parallel_construction',
      { parallel_construction: 1, construction_robotics: 2 },
      {
        laboratory: 5,
        core: 6,
      }
    ),
    [
      { type: 'building', key: 'core', level: 12, current: 6 },
      { type: 'research', key: 'spectral_analysis', level: 1, current: 0 },
    ]
  );
  assert.deepEqual(researchBlockers('research_network', { research_network: 1 }, {}), [
    { type: 'maxed' },
  ]);
});

test('Fabrication Lines, Parallel Shipyards and Shields rise with their prerequisite', () => {
  const buildings = { laboratory: 5, shipyard: 10, warehouse: 3 };
  for (const [key, prerequisite] of [
    ['fabrication_lines', 'construction_robotics'],
    ['parallel_shipyards', 'construction_robotics'],
    ['shields', 'armor'],
  ] as const) {
    const { maxLevel } = researchDefinitions.find((definition) => definition.key === key)!;
    for (let level = 1; level <= maxLevel; level++) {
      const at = (reached: number) =>
        researchBlockers(key, { [key]: level - 1, [prerequisite]: reached }, buildings);
      assert.deepEqual(at(level - 1), [
        { type: 'research', key: prerequisite, level, current: level - 1 },
      ]);
      assert.deepEqual(at(level), []);
    }
  }
  assert.deepEqual(researchBlockers('hardened_storage', {}, buildings), [
    { type: 'research', key: 'cargo_compression', level: 1, current: 0 },
  ]);
});

test('kyber and astatine are never needed before the research that reveals them', () => {
  const spectral = resourcesNeeded(closure('spectral_analysis'));
  assert.ok(!spectral.has('kyber_crystal') && !spectral.has('astatine'), [...spectral].join());
  const deep = closure('deep_spectral_analysis');
  // Deep Spectral needs Spectral, so Kyber is fine here, Astatine is not.
  assert.ok(!resourcesNeeded(deep).has('astatine'));
  assert.deepEqual(closure('spectral_analysis').buildings, { laboratory: 3, scanner: 5 });
});

test('every ship and defense unlock is reachable and the starter units need nothing', () => {
  for (const unit of [...spacecrafts, ...defenseUpgrades]) {
    for (const [key, level] of entriesOf(unit.requirements.research ?? {})) {
      const definition = researchDefinitions.find((candidate) => candidate.key === key);
      assert.ok(definition && level <= definition.maxLevel, `${unit.key} needs ${key} ${level}`);
    }
  }
  assert.deepEqual(spacecrafts.find((ship) => ship.key === 'mole')?.requirements, {});
  assert.deepEqual(
    defenseUpgrades.find((upgrade) => upgrade.key === 'armor_plating')?.requirements,
    {}
  );
});

test('research modifiers follow the levels', () => {
  const none = researchModifiers({});
  assert.equal(none.miningRate, 1);
  assert.equal(none.buildSlots, 1);
  assert.equal(none.stationLimit, 1);
  assert.equal(none.canExplore, false);
  assert.deepEqual(none.visibleResources, ['carbon', 'titanium', 'hydrogenium']);

  const full = researchModifiers({
    extraction_algorithms: 5,
    deep_core_drilling: 5,
    nanite_assembly: 5,
    parallel_construction: 2,
    colony_logistics: 1,
    frontier_charter: 8,
    long_range_survey: 1,
    spectral_analysis: 1,
    deep_spectral_analysis: 1,
  });
  assert.equal(full.miningRate, 1.5);
  assert.equal(full.yield, 1.3);
  assert.equal(full.buildingCost, 0.75);
  assert.equal(full.buildSlots, 3);
  // Home station plus 10 colonies: 2 from Colony Logistics, one per Frontier Charter level.
  assert.equal(full.stationLimit, 11);
  assert.equal(researchModifiers({ colony_logistics: 1 }).stationLimit, 3);
  assert.equal(researchModifiers({ colony_logistics: 1, frontier_charter: 3 }).stationLimit, 6);
  assert.equal(none.colonyBuildingLevel, 1);
  assert.equal(researchModifiers({ prefab_colonies: 1 }).colonyBuildingLevel, 5);
  assert.equal(full.canExplore, true);
  assert.deepEqual(full.visibleResources, [
    'carbon',
    'titanium',
    'hydrogenium',
    'kyber_crystal',
    'astatine',
  ]);
});

test('the effect shown in the tree matches what one level changes', () => {
  const base = researchModifiers({});
  const field: Partial<Record<ResearchKey, keyof typeof base>> = {
    extraction_algorithms: 'miningRate',
    cargo_compression: 'cargo',
    hardened_storage: 'storage',
    deep_core_drilling: 'yield',
    ion_propulsion: 'speed',
    sensor_arrays: 'scannerRange',
    colony_logistics: 'stationLimit',
    frontier_charter: 'stationLimit',
    construction_robotics: 'constructionBonus',
    fabrication_lines: 'shipBuildBonus',
    parallel_shipyards: 'shipSlots',
    parallel_construction: 'buildSlots',
    research_network: 'researchSlots',
    nanite_assembly: 'buildingCost',
    weapons: 'attack',
    armor: 'shipDefense',
    shields: 'stationDefense',
    damage_control: 'integrityDamageTaken',
    structural_reinforcement: 'maxIntegrity',
    fleet_coordination: 'crew',
    siege_doctrine: 'siegeDamage',
  };
  for (const definition of researchDefinitions.filter((d) => d.effect)) {
    const key = field[definition.key];
    assert.ok(key, `${definition.key} has no modifier mapping`);
    const delta = Math.abs(
      Number(researchModifiers({ [definition.key]: 1 })[key]) - Number(base[key])
    );
    const expected = definition.effect!.format === 'count' || key.endsWith('Bonus') ? 1 : 0.01;
    assert.ok(
      Math.abs(delta - definition.effect!.perLevel * expected) < 1e-9,
      `${definition.key}: tree says ${definition.effect!.perLevel}, code changes ${delta}`
    );
  }
});

test('capital ships need Capital Hulls, and level II waits for the Tier 5 laboratory', () => {
  const lines = { weapons: 5, armor: 5, shields: 4, ion_propulsion: 2, fabrication_lines: 3 };
  const needs = (key: string) =>
    spacecrafts.find((ship) => ship.key === key)?.requirements.research?.capital_hulls;
  assert.equal(needs('ares'), 1);
  assert.equal(needs('nova'), 1);
  assert.equal(needs('horus'), 2);
  assert.equal(needs('reaper'), 2);
  assert.equal(needs('merlin'), undefined);

  const labTen = { laboratory: 10 };
  assert.deepEqual(researchBlockers('capital_hulls', lines, labTen), []);
  assert.deepEqual(researchBlockers('capital_hulls', { ...lines, capital_hulls: 1 }, labTen), [
    { type: 'building', key: 'laboratory', level: 11, current: 10 },
  ]);
  assert.deepEqual(
    researchBlockers('capital_hulls', { ...lines, capital_hulls: 1 }, { laboratory: 11 }),
    []
  );
});
