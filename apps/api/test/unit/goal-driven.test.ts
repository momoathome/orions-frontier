import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GoalCandidate } from '../../src/services/bot/goal-driven-v1.js';
import {
  activeGoalCommitment,
  adaptCategoryWeights,
  CATEGORY_WEIGHTS,
  categoryWeightsFor,
  scoreCandidate,
  selectGoal,
} from '../../src/services/bot/goal-driven-v1.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const cand = (
  overrides: Partial<GoalCandidate> & { goalType: GoalCandidate['goalType']; targetRef: string }
): GoalCandidate => ({
  category: 'economy',
  baseNeed: 50,
  opportunity: 20,
  longTermValue: 30,
  commitment: 0,
  cost: 20,
  risk: 10,
  blockers: 0,
  ...overrides,
});

// ---------------------------------------------------------------------------
// All four profile weightings produce different scores
// ---------------------------------------------------------------------------

test('each profile scores the same candidate differently', () => {
  const c = cand({ goalType: 'increase_income', targetRef: 'station:a' });

  const industrialist = scoreCandidate(c, 'industrialist');
  const pioneer = scoreCandidate(c, 'pioneer');
  const technocrat = scoreCandidate(c, 'technocrat');
  const warlord = scoreCandidate(c, 'warlord');

  // Economy weight: industrialist=1.5, pioneer=1.0, technocrat=1.0, warlord=1.0
  // So industrialist should have the highest baseNeed contribution for economy goals
  assert.ok(
    industrialist.score > warlord.score,
    'industrialist should score economy higher than warlord'
  );

  // Check that scores are distinct (different riskWeight etc.)
  const scores = new Set([industrialist.score, pioneer.score, technocrat.score, warlord.score]);
  assert.equal(scores.size, 4, 'All four profiles must produce different scores');
});

test('each profile prefers its own category', () => {
  const economyCand = cand({
    goalType: 'increase_income',
    targetRef: 'station:a',
    category: 'economy',
    baseNeed: 80,
    opportunity: 0,
    longTermValue: 0,
  });
  const researchCand = cand({
    goalType: 'research_technology',
    targetRef: 'tech:foo',
    category: 'research',
    baseNeed: 80,
    opportunity: 0,
    longTermValue: 0,
  });
  const expansionCand = cand({
    goalType: 'explore_sector',
    targetRef: 'sector:1:2',
    category: 'expansion',
    baseNeed: 80,
    opportunity: 0,
    longTermValue: 0,
  });
  const conflictCand = cand({
    goalType: 'raid',
    targetRef: 'user:b',
    category: 'conflict',
    baseNeed: 80,
    opportunity: 0,
    longTermValue: 0,
  });

  const candidates = [economyCand, researchCand, expansionCand, conflictCand];

  // Industrialist → prefers economy
  let result = selectGoal(candidates, 'industrialist', null);
  assert.equal(result.selected?.goalType, 'increase_income', 'industrialist prefers economy');

  // Pioneer → prefers expansion
  result = selectGoal(candidates, 'pioneer', null);
  assert.equal(result.selected?.goalType, 'explore_sector', 'pioneer prefers expansion');

  // Technocrat → prefers research
  result = selectGoal(candidates, 'technocrat', null);
  assert.equal(result.selected?.goalType, 'research_technology', 'technocrat prefers research');

  // Warlord → prefers conflict
  result = selectGoal(candidates, 'warlord', null);
  assert.equal(result.selected?.goalType, 'raid', 'warlord prefers conflict');
});

test('every profile can select goals from every strategic category', () => {
  const candidates: GoalCandidate[] = [
    cand({
      goalType: 'increase_income',
      targetRef: 'station:a',
      category: 'economy',
      baseNeed: 80,
    }),
    cand({
      goalType: 'research_technology',
      targetRef: 'tech:a:vector_navigation',
      category: 'research',
      baseNeed: 80,
    }),
    cand({
      goalType: 'explore_sector',
      targetRef: 'sector:1:2',
      category: 'expansion',
      baseNeed: 80,
    }),
    cand({
      goalType: 'raid',
      targetRef: 'station:target',
      category: 'conflict',
      baseNeed: 80,
    }),
  ];
  for (const profile of ['industrialist', 'pioneer', 'technocrat', 'warlord'] as const) {
    for (const candidate of candidates) {
      assert.ok(
        scoreCandidate(candidate, profile).score > 0,
        `${profile} must be able to select ${candidate.category}`
      );
    }
  }
});

// ---------------------------------------------------------------------------
// Hysteresis (25% threshold)
// ---------------------------------------------------------------------------

test('keeps current goal when alternative is not 25% higher', () => {
  const current = cand({ goalType: 'stabilize_station', targetRef: 'station:a', baseNeed: 50 });
  const alternative = cand({ goalType: 'increase_income', targetRef: 'station:b', baseNeed: 58 });

  // alternative scores ~16% higher, below threshold
  const result = selectGoal([current, alternative], 'industrialist', {
    goalType: 'stabilize_station',
    targetRef: 'station:a',
  });

  assert.equal(result.selected?.goalType, 'stabilize_station');
  assert.ok(result.reason.includes('Keeping'));
});

test('switches when alternative is 25% higher', () => {
  const current = cand({ goalType: 'stabilize_station', targetRef: 'station:a', baseNeed: 50 });
  const alternative = cand({ goalType: 'increase_income', targetRef: 'station:b', baseNeed: 90 });

  // alternative scores significantly higher, above 25% threshold
  const result = selectGoal([current, alternative], 'industrialist', {
    goalType: 'stabilize_station',
    targetRef: 'station:a',
  });

  assert.equal(result.selected?.goalType, 'increase_income');
  assert.ok(result.reason.includes('Switching'));
});

test('switches to highest when current goal is no longer a candidate', () => {
  const a = cand({ goalType: 'increase_income', targetRef: 'station:a', baseNeed: 60 });
  const b = cand({ goalType: 'increase_income', targetRef: 'station:b', baseNeed: 80 });

  const result = selectGoal([a, b], 'industrialist', {
    goalType: 'stabilize_station',
    targetRef: 'station:old',
  });

  assert.equal(result.selected?.targetRef, 'station:b');
});

// ---------------------------------------------------------------------------
// Tie-breaking
// ---------------------------------------------------------------------------

test('ties broken by goalType then targetRef', () => {
  const a = cand({ goalType: 'increase_income', targetRef: 'station:b', baseNeed: 50 });
  const b = cand({ goalType: 'increase_income', targetRef: 'station:a', baseNeed: 50 });
  const c = cand({ goalType: 'stabilize_station', targetRef: 'station:c', baseNeed: 50 });

  const result = selectGoal([a, b, c], 'industrialist', null);

  // Same score: increase_income < stabilize_station alphabetically
  assert.equal(result.selected?.goalType, 'increase_income');

  // If we only keep increase_income ones, station:a < station:b
  const result2 = selectGoal([a, b], 'industrialist', null);
  assert.equal(result2.selected?.targetRef, 'station:a');
});

// ---------------------------------------------------------------------------
// No positive score
// ---------------------------------------------------------------------------

test('returns null when no candidate has positive score', () => {
  const bad = cand({
    goalType: 'increase_income',
    targetRef: 'station:a',
    baseNeed: 0,
    opportunity: 0,
    longTermValue: 0,
    cost: 100,
  });

  const result = selectGoal([bad], 'industrialist', null);
  assert.equal(result.selected, null);
  assert.ok(result.reason.includes('non-positive'));
});

// ---------------------------------------------------------------------------
// Empty candidates
// ---------------------------------------------------------------------------

test('returns null for empty candidate list', () => {
  const result = selectGoal([], 'industrialist', null);
  assert.equal(result.selected, null);
  assert.ok(result.reason.includes('No candidates'));
});

// ---------------------------------------------------------------------------
// Determinism: identical input → identical output
// ---------------------------------------------------------------------------

test('identical input produces identical result', () => {
  const candidates = [
    cand({ goalType: 'increase_income', targetRef: 'station:a', baseNeed: 70 }),
    cand({
      goalType: 'research_technology',
      targetRef: 'tech:bar',
      baseNeed: 40,
      category: 'research',
    }),
    cand({
      goalType: 'explore_sector',
      targetRef: 'sector:1:2',
      baseNeed: 30,
      category: 'expansion',
    }),
  ];

  const result1 = selectGoal(candidates, 'technocrat', null);
  const result2 = selectGoal(candidates, 'technocrat', null);

  assert.deepEqual(result1, result2);
});

// ---------------------------------------------------------------------------
// Research generation: different states produce distinct candidates
// ---------------------------------------------------------------------------

import type { StationSnapshot } from '../../src/services/bot/goal-state.js';
import { analyzeConflictOpportunities, stepRaid } from '../../src/services/bot/goals/conflict.js';
import {
  generateIncreaseCapacityCandidate,
  generateIncreaseIncomeCandidate,
  generateStabilizeCandidate,
  stepIncreaseCapacity,
  stepIncreaseIncome,
  stepStabilizeStation,
} from '../../src/services/bot/goals/economy.js';
import { colonyName, stepEstablishColony } from '../../src/services/bot/goals/expansion.js';
import { generateBuildStrikeForceCandidate } from '../../src/services/bot/goals/military.js';
import {
  generateResearchCandidates,
  stepResearchTechnology,
} from '../../src/services/bot/goals/research.js';
import {
  generateSalvageCandidates,
  pickBestSalvageStation,
  stepSalvage,
} from '../../src/services/bot/goals/salvage.js';
import {
  buildingUpgradeCost,
  prioritizeStationsForStabilization,
  scannerCouldFindCosts,
  selectBestAsteroid,
} from '../../src/services/bot/goals/shared.js';
import type { GoalBotState } from '../../src/services/bot/goal-state.js';
import {
  checkUrgentMaintenance,
  generateGoalCandidates,
} from '../../src/services/bot/goal-lifecycle.js';

const baseStation = (overrides: Partial<StationSnapshot> = {}): StationSnapshot => ({
  id: 'station-1',
  name: 'Test Station',
  x: 0,
  y: 0,
  sectorId: 'sector-1',
  sectorX: 0,
  sectorY: 0,
  createdAt: new Date(0),
  storageCapacity: 1500,
  resources: { carbon: 1000, titanium: 1000, hydrogenium: 1000 },
  buildings: [
    { buildingKey: 'shipyard', level: 1, peakLevel: 1, upgradeEndsAt: null },
    { buildingKey: 'warehouse', level: 1, peakLevel: 1, upgradeEndsAt: null },
    { buildingKey: 'dock', level: 1, peakLevel: 1, upgradeEndsAt: null },
    { buildingKey: 'hangar', level: 1, peakLevel: 1, upgradeEndsAt: null },
    { buildingKey: 'laboratory', level: 1, peakLevel: 1, upgradeEndsAt: null },
    { buildingKey: 'scanner', level: 1, peakLevel: 1, upgradeEndsAt: null },
    { buildingKey: 'core', level: 1, peakLevel: 1, upgradeEndsAt: null },
  ],
  defense: [],
  fleets: [],
  builds: [],
  research: {},
  miningAssignments: [],
  trips: [],
  missions: [],
  combatMissions: [],
  ...overrides,
});

const baseState = (
  station: StationSnapshot,
  overrides: Partial<GoalBotState> = {}
): GoalBotState => ({
  userId: 'bot-1',
  now: new Date('2026-01-01T00:00:00.000Z'),
  completedExpeditions: 0,
  dronePriceBaseAt: null,
  ownStations: [station],
  visibleAsteroids: [
    {
      id: 'asteroid-1',
      x: 100,
      y: 0,
      size: 'small' as const,
      kind: 'asteroid' as const,
      remainingByResource: { carbon: 1_000 },
      remainingAmount: 1_000,
    },
  ],
  visibleStations: [],
  visibleDebris: [],
  combatReports: [],
  conflictDiagnostics: { protectedOwnerIds: [] },
  research: { levels: station.research, active: [], slots: 1 },
  ...overrides,
});

test('station stabilization uses real assignments and storage headroom', async () => {
  const assignment = {
    id: 'assignment-1',
    asteroidId: 'asteroid-1',
    spacecraftKey: 'mole',
    assignedAmount: 1,
    recallRequestedAmount: 0,
    status: 'traveling_to_asteroid',
  };
  const stable = baseStation({ miningAssignments: [assignment] });
  assert.equal(generateStabilizeCandidate(baseState(stable), stable), null);
  assert.equal(
    (await stepStabilizeStation(baseState(stable), stable, 'industrialist')).type,
    'complete'
  );

  const full = baseStation({
    resources: { carbon: 1_500, titanium: 1_500, hydrogenium: 1_500 },
    miningAssignments: [assignment],
  });
  const result = await stepStabilizeStation(baseState(full), full, 'industrialist');
  assert.equal(result.type, 'success');
  assert.equal(result.intent.type, 'upgrade_building');
});

test('capacity goals exist only for a demonstrated local bottleneck', () => {
  const ordinary = baseStation();
  assert.equal(generateIncreaseCapacityCandidate(baseState(ordinary), ordinary), null);
});

test('lost levels are repaired first, for half the price', () => {
  const healthy = baseStation({
    resources: { carbon: 5_000, titanium: 5_000, hydrogenium: 5_000 },
  });
  const station = {
    ...healthy,
    buildings: healthy.buildings.map((building) =>
      building.buildingKey === 'dock' ? { ...building, peakLevel: building.level + 2 } : building
    ),
  };
  const candidate = generateIncreaseCapacityCandidate(baseState(station), station);
  assert.equal(candidate?.targetRef, `station:${station.id}:dock`);
  const total = (costs: { amount: number }[]) => costs.reduce((sum, c) => sum + c.amount, 0);
  const [half, full] = [station, healthy].map((s) => total(buildingUpgradeCost(s, 'dock')));
  assert.ok(half! <= full! / 2 + 15 && half! >= full! / 2 - 15);
});

test('storage pressure keeps warehouse expansion urgent at higher levels', () => {
  const assignment = {
    id: 'assignment-1',
    asteroidId: 'asteroid-1',
    spacecraftKey: 'mole',
    assignedAmount: 1,
    recallRequestedAmount: 0,
    status: 'mining',
  };
  const station = baseStation({
    resources: { carbon: 100_000, titanium: 100_000, hydrogenium: 100_000 },
    buildings: baseStation().buildings.map((building) =>
      building.buildingKey === 'warehouse' ? { ...building, level: 7 } : building
    ),
    miningAssignments: [assignment],
  });
  const state = baseState(station);

  assert.equal(
    generateIncreaseCapacityCandidate(state, station)?.targetRef,
    'station:station-1:warehouse'
  );
});

test('capacity goal completes after its concrete bottleneck is resolved', async () => {
  const station = baseStation();
  const result = await stepIncreaseCapacity(
    baseState(station),
    station,
    'station:station-1:warehouse',
    'industrialist'
  );

  assert.equal(result.type, 'complete');
  assert.equal(result.goalType, 'increase_capacity');
});

test('asteroid selection ignores resources that the station cannot store', () => {
  const station = baseStation({
    resources: { carbon: 1_500, titanium: 0, hydrogenium: 0 },
  });
  const state = baseState(station, {
    visibleAsteroids: [
      {
        id: 'carbon-full',
        x: 10,
        y: 0,
        size: 'small' as const,
        kind: 'asteroid' as const,
        remainingByResource: { carbon: 10_000 },
        remainingAmount: 10_000,
      },
      {
        id: 'titanium-open',
        x: 1_000,
        y: 0,
        size: 'small' as const,
        kind: 'asteroid' as const,
        remainingByResource: { titanium: 10_000 },
        remainingAmount: 10_000,
      },
    ],
  });

  assert.equal(selectBestAsteroid(state, station, 'mole')?.id, 'titanium-open');
});

test('only a large miner takes a massive asteroid', () => {
  const station = baseStation();
  const rock = (id: string, size: 'small' | 'massive', x: number) => ({
    id,
    x,
    y: 0,
    size,
    kind: 'asteroid' as const,
    remainingByResource: { carbon: 100_000 },
    remainingAmount: 100_000,
  });
  const state = baseState(station, {
    visibleAsteroids: [rock('massive-near', 'massive', 10), rock('small-far', 'small', 2_000)],
  });

  assert.equal(selectBestAsteroid(state, station, 'mole')?.id, 'small-far');
  assert.equal(selectBestAsteroid(state, station, 'titan')?.id, 'massive-near');
});

test('a scanner only helps for a missing resource the account can see and has not found', () => {
  const station = baseStation({ resources: { carbon: 0, titanium: 0, hydrogenium: 0 } });
  const state = baseState(station);
  const find = (resourceKey: ResourceKey, research = {}) =>
    scannerCouldFindCosts(
      { ...state, research: { ...state.research, levels: research } },
      station,
      [{ resourceKey, amount: 100 }]
    );

  // Astatine stays hidden until Deep Spectral Analysis, so scanning cannot reveal it.
  assert.equal(find('astatine'), false);
  assert.equal(find('astatine', { deep_spectral_analysis: 1 }), true);
  // Carbon already lies on a visible asteroid: the bot needs a miner, not a scanner.
  assert.equal(find('carbon'), false);
  assert.equal(find('titanium'), true);
});

test('warlords without foreign contact prioritize scanner reach', () => {
  const station = baseStation();
  const state = baseState(station);

  assert.equal(
    generateIncreaseCapacityCandidate(state, station, 'warlord')?.targetRef,
    'station:station-1:scanner'
  );
  assert.equal(generateIncreaseCapacityCandidate(state, station, 'industrialist'), null);
  assert.equal(
    generateIncreaseCapacityCandidate({ ...state, completedExpeditions: 2 }, station, 'warlord'),
    null
  );
  assert.equal(
    generateIncreaseCapacityCandidate(
      {
        ...state,
        visibleStations: [
          {
            id: 'foreign-station',
            name: 'Foreign Station',
            x: 100,
            y: 0,
            chunkX: 0,
            chunkY: 0,
            ownerType: 'player',
            ownerId: 'opponent-1',
            ownerName: 'owner',
            allianceTag: null,
            isOwn: false,
            scanned: true,
            integrity: null,
            coreProtected: null,
            visualProfile: {
              scaleTier: 1,
              modules: {
                core: 0,
                shipyard: 0,
                warehouse: 0,
                scanner: 0,
                dock: 0,
                hangar: 0,
                laboratory: 0,
              },
              defense: {
                armor_plating: 0,
                guardian_cannon: 0,
                defense_drones: 0,
                minefield: 0,
              },
              traffic: { civilian: 0, military: 0 },
            },
          },
        ],
      },
      station,
      'warlord'
    ),
    null
  );
});

test('income expansion prepares enough Dock crew for a Titan, whatever the Hangar holds', async () => {
  const station = baseStation({
    resources: { carbon: 10_000, titanium: 10_000, hydrogenium: 10_000, kyber_crystal: 1_000 },
    buildings: baseStation().buildings.map((building) =>
      building.buildingKey === 'shipyard' ? { ...building, level: 5 } : building
    ),
    fleets: [
      { spacecraftKey: 'mole', amount: 9, lockedAmount: 9 },
      { spacecraftKey: 'merlin', amount: 20, lockedAmount: 0 },
    ],
    research: { extraction_algorithms: 4, cargo_compression: 3 },
  });
  const result = await stepIncreaseIncome(baseState(station), station, 'warlord');

  assert.equal(result.type, 'success');
  assert.equal(result.intent.type, 'upgrade_building');
  assert.equal(result.intent.buildingKey, 'dock');
});

test('income goal hands a Titan that lacks research to the research goal', () => {
  const fleets = [{ spacecraftKey: 'mole', amount: 3, lockedAmount: 0 }];
  const resources = { carbon: 10_000, titanium: 10_000, hydrogenium: 10_000, kyber_crystal: 1_000 };
  const shipyard = (level: number) =>
    baseStation().buildings.map((building) =>
      building.buildingKey === 'shipyard' ? { ...building, level } : building
    );
  const income = (station: ReturnType<typeof baseStation>) =>
    generateIncreaseIncomeCandidate(baseState(station), station)?.goalType;

  // Research comes before the Shipyard; once it stands, the Shipyard upgrade is this goal's step.
  assert.equal(income(baseStation({ resources, fleets, buildings: shipyard(1) })), undefined);
  assert.equal(income(baseStation({ resources, fleets, buildings: shipyard(5) })), undefined);
  assert.equal(
    income(
      baseStation({
        resources,
        fleets,
        buildings: shipyard(1),
        research: { extraction_algorithms: 4, cargo_compression: 3 },
      })
    ),
    'increase_income'
  );
  assert.equal(
    income(
      baseStation({
        resources,
        fleets,
        buildings: shipyard(5),
        research: { extraction_algorithms: 4, cargo_compression: 3 },
      })
    ),
    'increase_income'
  );
});

test('saving goals send an idle miner toward their missing resource', async () => {
  const station = baseStation({
    resources: { carbon: 1_000, titanium: 1_000, hydrogenium: 1_000, kyber_crystal: 0 },
    buildings: baseStation().buildings.map((building) =>
      building.buildingKey === 'shipyard' ? { ...building, level: 5 } : building
    ),
    fleets: [{ spacecraftKey: 'mole', amount: 3, lockedAmount: 2 }],
    research: { extraction_algorithms: 4, cargo_compression: 3 },
    miningAssignments: [
      {
        id: 'assignment-1',
        asteroidId: 'carbon-field',
        spacecraftKey: 'mole',
        assignedAmount: 2,
        recallRequestedAmount: 0,
        status: 'mining',
      },
    ],
  });
  const state = baseState(station, {
    visibleAsteroids: [
      {
        id: 'carbon-field',
        x: 10,
        y: 0,
        size: 'small' as const,
        kind: 'asteroid' as const,
        remainingByResource: { carbon: 10_000 },
        remainingAmount: 10_000,
      },
      {
        id: 'kyber-field',
        x: 1_000,
        y: 0,
        size: 'small' as const,
        kind: 'asteroid' as const,
        remainingByResource: { kyber_crystal: 10_000 },
        remainingAmount: 10_000,
      },
    ],
  });
  const result = await stepIncreaseIncome(state, station, 'technocrat');

  assert.equal(result.type, 'success');
  assert.equal(result.intent.type, 'assign_miner');
  assert.equal(result.intent.asteroidId, 'kyber-field');
});

test('visible resources without a usable miner are not treated as an income path', () => {
  const station = baseStation({
    resources: { carbon: 0, titanium: 0, hydrogenium: 0 },
    fleets: [{ spacecraftKey: 'mole', amount: 1, lockedAmount: 1 }],
  });
  const state = baseState(station, {
    visibleAsteroids: [
      {
        id: 'rich-field',
        x: 100,
        y: 0,
        size: 'small' as const,
        kind: 'asteroid' as const,
        remainingByResource: { carbon: 10_000, titanium: 10_000, hydrogenium: 10_000 },
        remainingAmount: 30_000,
      },
    ],
  });

  assert.equal(generateIncreaseIncomeCandidate(state, station), null);
});

test('resource costs above local storage capacity are not treated as mineable', async () => {
  const station = baseStation({
    storageCapacity: 50,
    resources: { carbon: 0, titanium: 0, hydrogenium: 0 },
    fleets: [{ spacecraftKey: 'mole', amount: 1, lockedAmount: 0 }],
  });
  const state = baseState(station, {
    visibleAsteroids: [
      {
        id: 'rich-field',
        x: 100,
        y: 0,
        size: 'small' as const,
        kind: 'asteroid' as const,
        remainingByResource: { carbon: 10_000, titanium: 10_000, hydrogenium: 10_000 },
        remainingAmount: 30_000,
      },
    ],
  });

  assert.equal(generateIncreaseIncomeCandidate(state, station), null);
  assert.equal((await stepIncreaseIncome(state, station, 'industrialist')).type, 'blocked');
});

test('colonization without a settler works toward one instead of using a miner', async () => {
  const station = baseStation({ fleets: [{ spacecraftKey: 'mole', amount: 3, lockedAmount: 0 }] });
  const result = await stepEstablishColony(baseState(station), station, 'sector:1:0', 'pioneer');

  assert.equal(result.type, 'success');
  assert.notEqual(result.intent.type, 'start_colonization');
  assert.ok(!('spacecraftKey' in result.intent) || result.intent.spacecraftKey !== 'mole');
});

test('research does not claim to save when the station has no income', async () => {
  const station = baseStation({
    resources: { carbon: 0, titanium: 0, hydrogenium: 0 },
  });
  const result = await stepResearchTechnology(
    baseState(station),
    station,
    'tech:station-1:extraction_algorithms:1',
    'technocrat'
  );
  assert.equal(result.type, 'blocked');
});

test('research candidates require a reachable resource and laboratory path', () => {
  const noIncome = baseStation({
    resources: { carbon: 1, titanium: 1, hydrogenium: 1 },
    research: { extraction_algorithms: 1 },
  });
  assert.deepEqual(generateResearchCandidates(baseState(noIncome), noIncome), []);

  const withIncome = baseStation({
    ...noIncome,
    miningAssignments: [
      {
        id: 'assignment-1',
        asteroidId: 'asteroid-1',
        spacecraftKey: 'mole',
        assignedAmount: 1,
        recallRequestedAmount: 0,
        status: 'mining',
      },
    ],
  });
  assert.ok(
    generateResearchCandidates(
      baseState(withIncome, {
        visibleAsteroids: [
          {
            id: 'asteroid-1',
            x: 100,
            y: 0,
            size: 'small' as const,
            kind: 'asteroid' as const,
            remainingByResource: {
              carbon: 1_000,
              titanium: 1_000,
              hydrogenium: 1_000,
            },
            remainingAmount: 3_000,
          },
        ],
      }),
      withIncome
    ).length > 0
  );
});

test('an unstable colony is prioritized ahead of the initial station', () => {
  const initial = baseStation({ id: 'station-initial', createdAt: new Date(0) });
  const colony = baseStation({
    id: 'station-colony',
    createdAt: new Date(1),
    fleets: [{ spacecraftKey: 'titan', amount: 1, lockedAmount: 0 }],
  });
  const state = baseState(initial, { ownStations: [initial, colony] });

  assert.deepEqual(
    prioritizeStationsForStabilization(state).map((station) => station.id),
    ['station-colony', 'station-initial']
  );
  assert.ok(
    (generateStabilizeCandidate(state, colony)?.commitment ?? 0) >
      (generateStabilizeCandidate(state, initial)?.commitment ?? 0)
  );
});

test('a colony without a miner spends its cargo only on its first Mole', async () => {
  const initial = baseStation({
    id: 'station-initial',
    createdAt: new Date(0),
    fleets: [{ spacecraftKey: 'mole', amount: 1, lockedAmount: 0 }],
  });
  // Fresh colony: the settler cargo and no ships, as foundColony lands it.
  const colony = baseStation({
    id: 'station-colony',
    createdAt: new Date(1),
    resources: { carbon: 250, titanium: 300, hydrogenium: 275 },
    defense: [{ upgradeKey: 'armor_plating', level: 0, peakLevel: 0, upgradeEndsAt: null }],
  });
  const state = baseState(initial, { ownStations: [initial, colony] });

  const colonyGoals = (await generateGoalCandidates(state, 'warlord')).filter(
    (candidate) => candidate.targetRef === 'station:station-colony'
  );
  assert.deepEqual([...new Set(colonyGoals.map((candidate) => candidate.goalType))].sort(), [
    'increase_income',
    'stabilize_station',
  ]);
  const step = await stepStabilizeStation(state, colony, 'warlord');
  assert.equal(step.type, 'success');
  assert.deepEqual(step.intent, {
    type: 'build_spacecraft',
    stationId: 'station-colony',
    spacecraftKey: 'mole',
    amount: 1,
  });
});

test('urgent miner maintenance acts on an unstable colony first', async () => {
  const initial = baseStation({
    id: 'station-initial',
    createdAt: new Date(0),
    fleets: [{ spacecraftKey: 'mole', amount: 1, lockedAmount: 0 }],
  });
  const colony = baseStation({
    id: 'station-colony',
    createdAt: new Date(1),
    fleets: [{ spacecraftKey: 'titan', amount: 1, lockedAmount: 0 }],
  });
  const result = await checkUrgentMaintenance(
    baseState(initial, { ownStations: [initial, colony] })
  );

  assert.equal(result?.type, 'success');
  assert.equal(result.intent.type, 'assign_miner');
  assert.equal(result.intent.stationId, 'station-colony');
  assert.equal(result.intent.spacecraftKey, 'titan');
});

test('a lone miner on the wrong resource is recalled and sent to the starved one', async () => {
  const asteroid = (id: string, x: number, remainingByResource: Record<string, number>) => ({
    id,
    x,
    y: 0,
    size: 'small' as const,
    kind: 'asteroid' as const,
    remainingByResource,
    remainingAmount: 4_000,
  });
  const visibleAsteroids = [
    asteroid('hydrogenium-field', 50, { hydrogenium: 4_000 }),
    asteroid('titanium-field', 400, { titanium: 4_000 }),
  ];
  const assignment = {
    id: 'assignment-1',
    asteroidId: 'hydrogenium-field',
    spacecraftKey: 'mole',
    assignedAmount: 1,
    recallRequestedAmount: 0,
    status: 'mining',
  };
  const stuck = baseStation({
    resources: { carbon: 1_000, titanium: 20, hydrogenium: 900 },
    fleets: [{ spacecraftKey: 'mole', amount: 1, lockedAmount: 1 }],
    miningAssignments: [assignment],
  });

  // The Mole income goal stays alive instead of "No candidates available".
  assert.ok(generateIncreaseIncomeCandidate(baseState(stuck, { visibleAsteroids }), stuck));
  const recall = await checkUrgentMaintenance(baseState(stuck, { visibleAsteroids }));
  assert.equal(recall?.type, 'success');
  assert.deepEqual(recall.intent, {
    type: 'recall_miner',
    stationId: 'station-1',
    assignmentId: 'assignment-1',
    asteroidId: 'hydrogenium-field',
  });

  const recalling = baseStation({
    ...stuck,
    miningAssignments: [{ ...assignment, recallRequestedAmount: 1 }],
  });
  assert.equal(await checkUrgentMaintenance(baseState(recalling, { visibleAsteroids })), null);

  const docked = baseStation({
    ...stuck,
    fleets: [{ spacecraftKey: 'mole', amount: 1, lockedAmount: 0 }],
    miningAssignments: [],
  });
  const reassign = await checkUrgentMaintenance(baseState(docked, { visibleAsteroids }));
  assert.equal(reassign?.type, 'success');
  assert.equal(reassign.intent.type, 'assign_miner');
  assert.equal(reassign.intent.asteroidId, 'titanium-field');
});

test('a miner on a resource the storage cannot take moves to one with room', async () => {
  const asteroid = (id: string, x: number, remainingByResource: Record<string, number>) => ({
    id,
    x,
    y: 0,
    size: 'small' as const,
    kind: 'asteroid' as const,
    remainingByResource,
    remainingAmount: 4_000,
  });
  const visibleAsteroids = [
    asteroid('hydrogenium-field', 50, { hydrogenium: 4_000 }),
    asteroid('titanium-field', 400, { titanium: 4_000 }),
  ];
  const assignment = {
    id: 'assignment-1',
    asteroidId: 'hydrogenium-field',
    spacecraftKey: 'mole',
    assignedAmount: 1,
    recallRequestedAmount: 0,
    status: 'mining',
  };
  // Titanium is well above a quarter of storage, so the starved-resource rule stays silent.
  const station = (hydrogenium: number) =>
    baseStation({
      resources: { carbon: 700, titanium: 700, hydrogenium },
      fleets: [{ spacecraftKey: 'mole', amount: 1, lockedAmount: 1 }],
      miningAssignments: [assignment],
    });

  const recall = await checkUrgentMaintenance(baseState(station(1_500), { visibleAsteroids }));
  assert.ok(recall?.type === 'success');
  assert.deepEqual(recall.intent, {
    type: 'recall_miner',
    stationId: 'station-1',
    assignmentId: 'assignment-1',
    asteroidId: 'hydrogenium-field',
  });
  assert.equal(await checkUrgentMaintenance(baseState(station(700), { visibleAsteroids })), null);
});

test('a lone miner on one starved resource is not recalled for another starved one', async () => {
  const asteroid = (id: string, x: number, remainingByResource: Record<string, number>) => ({
    id,
    x,
    y: 0,
    size: 'small' as const,
    kind: 'asteroid' as const,
    remainingByResource,
    remainingAmount: 4_000,
  });
  const visibleAsteroids = [
    asteroid('carbon-field', 50, { carbon: 4_000 }),
    asteroid('titanium-field', 400, { titanium: 4_000 }),
  ];
  // Every base resource is starved and no asteroid holds Hydrogenium, as at a fresh colony.
  const colony = baseStation({
    resources: { carbon: 170, titanium: 240, hydrogenium: 225 },
    fleets: [{ spacecraftKey: 'mole', amount: 1, lockedAmount: 1 }],
    miningAssignments: [
      {
        id: 'assignment-1',
        asteroidId: 'carbon-field',
        spacecraftKey: 'mole',
        assignedAmount: 1,
        recallRequestedAmount: 0,
        status: 'mining',
      },
    ],
  });
  assert.equal(await checkUrgentMaintenance(baseState(colony, { visibleAsteroids })), null);
});

const shipyardAt = (level: number, laboratory = 1) =>
  baseStation().buildings.map((building) =>
    building.buildingKey === 'shipyard'
      ? { ...building, level }
      : building.buildingKey === 'laboratory'
        ? { ...building, level: laboratory }
        : building
  );

test('a warlord without Weapons researches Weapons before it builds Merlins', async () => {
  const station = baseStation({
    buildings: shipyardAt(2),
    resources: { carbon: 1_000, titanium: 1_000, hydrogenium: 1_000 },
  });
  const state = baseState(station);
  assert.equal(generateBuildStrikeForceCandidate(state, station), null);
  const [best] = generateResearchCandidates(state, station, 'warlord').sort(
    (a, b) => b.baseNeed - a.baseNeed
  );
  assert.equal(best?.targetRef, 'tech:station-1:weapons:1');
});

test('a strike force with Weapons but no Shipyard 2 upgrades the Shipyard for its Merlins', async () => {
  const station = baseStation({
    buildings: shipyardAt(1),
    resources: { carbon: 1_000, titanium: 1_000, hydrogenium: 1_000 },
    research: { weapons: 1 },
  });
  const state = baseState(station);
  assert.equal(
    generateBuildStrikeForceCandidate(state, station, 'warlord')?.goalType,
    'build_strike_force'
  );
  const result = await stepBuildStrikeForce(state, station, `station:${station.id}`, 'warlord');
  assert.equal(result.type, 'success');
  assert.equal(result.intent.type, 'upgrade_building');
  assert.equal(result.intent.buildingKey, 'shipyard');
});

test('bots consider every research once its prerequisites stand', () => {
  const plenty = 10_000_000;
  for (const target of researchDefinitions) {
    const research = Object.fromEntries(
      researchDefinitions
        .filter((definition) => definition.key !== target.key)
        .map((definition) => [definition.key, definition.maxLevel])
    );
    const station = baseStation({
      buildings: baseStation().buildings.map((building) => ({ ...building, level: 15 })),
      resources: {
        carbon: plenty,
        titanium: plenty,
        hydrogenium: plenty,
        kyber_crystal: plenty,
        astatine: plenty,
      },
      research,
    });
    const refs = generateResearchCandidates(baseState(station), station).map((c) => c.targetRef);
    assert.ok(
      refs.includes(`tech:station-1:${target.key}:1`),
      `${target.key} is never a candidate`
    );
  }
});

test('a bot at its colony limit with Colony Logistics aims for the Frontier Charter', () => {
  const plenty = 10_000_000;
  const station = baseStation({
    buildings: baseStation().buildings.map((building) => ({ ...building, level: 15 })),
    resources: {
      carbon: plenty,
      titanium: plenty,
      hydrogenium: plenty,
      kyber_crystal: plenty,
      astatine: plenty,
    },
    research: { long_range_survey: 1, colony_logistics: 1, deep_spectral_analysis: 1 },
  });
  const colonies = [1, 2].map((n) => ({ ...station, id: `colony-${n}` }));
  const candidates = generateResearchCandidates(
    baseState(station, { ownStations: [station, ...colonies] }),
    station,
    'pioneer'
  );
  const [best] = candidates.sort((a, b) => b.baseNeed - a.baseNeed);
  assert.equal(best?.targetRef, 'tech:station-1:frontier_charter:1');
});

test('research candidates keep their cost on the 0-100 scale', () => {
  const station = baseStation({
    buildings: shipyardAt(1, 5),
    resources: { carbon: 2_000, titanium: 2_000, hydrogenium: 2_000 },
    research: { ion_propulsion: 2, sensor_arrays: 1 },
  });
  const costs = generateResearchCandidates(baseState(station), station, 'pioneer').map(
    (candidate) => [candidate.targetRef, candidate.cost] as const
  );
  // Long-Range Survey (Tier 2, 2,400 resources) stays a mid-range cost the scorer can weigh.
  assert.deepEqual(
    costs.find(([targetRef]) => targetRef === 'tech:station-1:long_range_survey:1'),
    ['tech:station-1:long_range_survey:1', 48]
  );
  assert.ok(costs.every(([, cost]) => cost >= 0 && cost <= 100));
});

test('a needed research behind the laboratory cap upgrades the laboratory first', async () => {
  const station = baseStation({
    buildings: shipyardAt(5, 1),
    resources: { carbon: 5_000, titanium: 5_000, hydrogenium: 5_000, kyber_crystal: 500 },
    fleets: [{ spacecraftKey: 'mole', amount: 3, lockedAmount: 0 }],
    research: { extraction_algorithms: 1, cargo_compression: 2 },
  });
  const state = baseState(station);
  const titanStep = await stepIncreaseIncome(state, station, 'industrialist');
  assert.equal(titanStep.type, 'blocked');

  const extraction = generateResearchCandidates(state, station).find((candidate) =>
    candidate.targetRef.endsWith(':extraction_algorithms:2')
  );
  assert.ok(extraction, 'the Titan unlock should stay a candidate despite the lab cap');
  const step = await stepResearchTechnology(state, station, extraction.targetRef, 'technocrat');
  assert.equal(step.type, 'success');
  assert.deepEqual(step.intent, {
    type: 'upgrade_building',
    stationId: 'station-1',
    buildingKey: 'laboratory',
  });
});

test('a research whose laboratory cannot be paid where it is raised is no candidate', () => {
  const research = { extraction_algorithms: 1, cargo_compression: 2 };
  const station = baseStation({
    buildings: shipyardAt(5, 0),
    resources: { carbon: 5_000, titanium: 5_000, hydrogenium: 5_000, kyber_crystal: 500 },
    fleets: [{ spacecraftKey: 'mole', amount: 3, lockedAmount: 0 }],
    research,
  });
  // The highest laboratory stands at an empty station without miners: no transport brings the bill.
  const high = baseStation({
    id: 'station-high',
    buildings: shipyardAt(1, 1),
    resources: {},
    research,
  });
  const state = baseState(station, { ownStations: [station, high] });
  const extraction = generateResearchCandidates(state, station).find((candidate) =>
    candidate.targetRef.endsWith(':extraction_algorithms:2')
  );
  assert.equal(extraction, undefined);
});

test('a laboratory cap is raised at the station with the highest laboratory', async () => {
  const resources = { carbon: 5_000, titanium: 5_000, hydrogenium: 5_000, kyber_crystal: 500 };
  const research = { extraction_algorithms: 3 };
  const high = baseStation({
    id: 'station-high',
    buildings: shipyardAt(1, 3),
    resources,
    research,
  });
  const low = baseStation({ id: 'station-low', buildings: shipyardAt(1, 1), resources, research });
  const state = baseState(low, { ownStations: [low, high] });
  const step = await stepResearchTechnology(
    state,
    low,
    'tech:station-low:extraction_algorithms:4',
    'technocrat'
  );
  assert.equal(step.type === 'success' && step.intent.type, 'upgrade_building');
  assert.equal(step.type === 'success' && step.intent.stationId, 'station-high');
});

test('a research bill larger than the storage upgrades the warehouse first', async () => {
  // Extraction Algorithms 1 needs 300 carbon; the warehouse holds 250.
  const station = baseStation({
    storageCapacity: 250,
    resources: { carbon: 240, titanium: 200, hydrogenium: 100 },
  });
  const step = await stepResearchTechnology(
    baseState(station),
    station,
    'tech:station-1:extraction_algorithms:1',
    'technocrat'
  );
  assert.equal(step.type === 'success' && step.intent.type, 'upgrade_building');
  assert.equal(
    step.type === 'success' && step.intent.type === 'upgrade_building' && step.intent.buildingKey,
    'warehouse'
  );
});

test('raid sends the smallest sufficient fighter group and no bomber', async () => {
  const station = baseStation({
    fleets: [
      { spacecraftKey: 'merlin', amount: 10, lockedAmount: 0 },
      { spacecraftKey: 'javelin', amount: 1, lockedAmount: 0 },
      { spacecraftKey: 'hammer', amount: 3, lockedAmount: 1 },
    ],
  });
  const state = baseState(station, {
    visibleStations: [
      {
        id: 'target-1',
        name: 'Target',
        x: 100,
        y: 0,
        chunkX: 0,
        chunkY: 0,
        ownerType: 'player',
        ownerId: 'opponent-1',
        ownerName: 'owner',
        allianceTag: null,
        isOwn: false,
        scanned: true,
        integrity: null,
        coreProtected: null,
        visualProfile: {
          scaleTier: 1,
          modules: {
            core: 0,
            shipyard: 0,
            warehouse: 0,
            scanner: 0,
            dock: 0,
            hangar: 0,
            laboratory: 0,
          },
          defense: {
            armor_plating: 1,
            guardian_cannon: 0,
            defense_drones: 0,
            minefield: 0,
          },
          traffic: { civilian: 0, military: 0 },
        },
      },
    ],
  });

  const result = await stepRaid(state, station, 'station:target-1', 'warlord');
  assert.equal(result.type, 'success');
  // Armor Plating tier 1 counts as 37 defense: the lone Javelin no longer suffices, 4 Merlins do.
  assert.deepEqual(result.intent.type === 'start_attack' ? result.intent.fleet : null, {
    merlin: 4,
  });
});

test('conflict opportunities record the authoritative exclusion stage', () => {
  const station = baseStation({
    fleets: [{ spacecraftKey: 'javelin', amount: 3, lockedAmount: 0 }],
  });
  const target = {
    id: 'target-1',
    name: 'Target',
    x: 100,
    y: 0,
    chunkX: 0,
    chunkY: 0,
    ownerType: 'player' as const,
    ownerId: 'opponent-1',
    ownerName: 'owner',
    allianceTag: null,
    isOwn: false,
    scanned: true,
    integrity: null,
    coreProtected: null,
    visualProfile: {
      scaleTier: 1 as const,
      modules: {
        core: 0 as const,
        shipyard: 0 as const,
        warehouse: 0 as const,
        scanner: 0 as const,
        dock: 0 as const,
        hangar: 0 as const,
        laboratory: 0 as const,
      },
      defense: {
        armor_plating: 0 as const,
        guardian_cannon: 0 as const,
        defense_drones: 0 as const,
        minefield: 0 as const,
      },
      traffic: { civilian: 0 as const, military: 0 as const },
    },
  };
  const protectedState = baseState(station, {
    visibleStations: [target],
    conflictDiagnostics: { protectedOwnerIds: ['opponent-1'] },
  });
  assert.deepEqual(analyzeConflictOpportunities(protectedState, 'warlord'), {
    visibleTargets: 1,
    eligibleAfterProtectionAndCooldown: 0,
    sufficientFleetAndReserve: 0,
    viableTargets: 0,
    lastExclusionStage: 'target_protected',
  });

  const unprotected = baseState(station, { visibleStations: [target] });
  const opportunity = analyzeConflictOpportunities(unprotected, 'warlord');
  assert.equal(opportunity.eligibleAfterProtectionAndCooldown, 1);
  assert.equal(opportunity.sufficientFleetAndReserve, 1);
  assert.equal(opportunity.lastExclusionStage, 'viable_target');
});

test('salvage must beat mining and chooses the best local station deterministically', () => {
  const near = baseStation({
    id: 'station-near',
    x: 0,
    fleets: [{ spacecraftKey: 'collector', amount: 1, lockedAmount: 0 }],
    resources: { carbon: 0, titanium: 0, hydrogenium: 0 },
  });
  const far = baseStation({
    id: 'station-far',
    x: 10_000,
    fleets: [{ spacecraftKey: 'collector', amount: 1, lockedAmount: 0 }],
    resources: { carbon: 0, titanium: 0, hydrogenium: 0 },
  });
  const profitable = baseState(near, {
    ownStations: [far, near],
    visibleDebris: [{ id: 'debris-rich', x: 100, y: 0, resources: { astatine: 1_000 } }],
  });
  assert.equal(pickBestSalvageStation(profitable, 'debris-rich')?.id, 'station-near');
  assert.equal(generateSalvageCandidates(profitable, 'industrialist').length, 1);

  const unprofitable = baseState(near, {
    visibleDebris: [{ id: 'debris-poor', x: 10_000_000, y: 0, resources: { carbon: 1 } }],
  });
  assert.equal(generateSalvageCandidates(unprofitable, 'industrialist').length, 0);
});

test('salvage counts the time to fill the hold, not only the flight', () => {
  const station = baseStation({
    fleets: [{ spacecraftKey: 'collector', amount: 1, lockedAmount: 0 }],
  });
  // Flight alone beats the nearby mole; flight plus 10 min of salvaging does not.
  const state = baseState(station, {
    visibleDebris: [{ id: 'debris-far', x: 1_700, y: 0, resources: { carbon: 250 } }],
  });
  assert.equal(pickBestSalvageStation(state, 'debris-far'), null);
});

test('bots salvage with their best idle salvagers, as many as the debris fills', async () => {
  const station = baseStation({
    fleets: [
      { spacecraftKey: 'collector', amount: 1, lockedAmount: 0 },
      { spacecraftKey: 'reclaimer', amount: 3, lockedAmount: 0 },
    ],
  });
  const state = baseState(station, {
    visibleDebris: [{ id: 'debris-rich', x: 100, y: 0, resources: { astatine: 1_000 } }],
  });
  const result = await stepSalvage(state, station, 'debris:debris-rich', 'industrialist');
  assert.equal(result.type, 'success');
  assert.equal(result.intent.type, 'assign_miner');
  assert.equal(result.intent.spacecraftKey, 'reclaimer');
  assert.equal(result.intent.amount, 2);
});

test('salvage that needs a collector waits for its research', () => {
  const station = baseStation({ resources: { carbon: 0, titanium: 0, hydrogenium: 0 } });
  const debris = [{ id: 'debris-rich', x: 100, y: 0, resources: { astatine: 1_000 } }];
  assert.equal(
    generateSalvageCandidates(baseState(station, { visibleDebris: debris }), 'industrialist')
      .length,
    0
  );
  const researched = { ...station, research: { cargo_compression: 2 } };
  assert.equal(
    generateSalvageCandidates(baseState(researched, { visibleDebris: debris }), 'industrialist')
      .length,
    1
  );
});

test('collector construction requires one-trip salvage payback', async () => {
  const station = baseStation({
    buildings: baseStation().buildings.map((building) =>
      building.buildingKey === 'shipyard' ? { ...building, level: 2 } : building
    ),
    research: { cargo_compression: 2 },
  });
  const poorState = baseState(station, {
    visibleDebris: [{ id: 'debris-poor', x: 100, y: 0, resources: { carbon: 1 } }],
  });
  assert.equal(
    (await stepSalvage(poorState, station, 'debris:debris-poor', 'industrialist')).type,
    'blocked'
  );

  const richState = baseState(station, {
    visibleDebris: [{ id: 'debris-rich', x: 100, y: 0, resources: { astatine: 1_000 } }],
  });
  const result = await stepSalvage(richState, station, 'debris:debris-rich', 'industrialist');
  assert.equal(result.type, 'success');
  assert.equal(result.intent.type, 'build_spacecraft');
  assert.equal(result.intent.spacecraftKey, 'collector');
});

test('started research is excluded from candidates', () => {
  const station = baseStation();
  const candidates = generateResearchCandidates(
    baseState(station, { research: { levels: {}, active: ['extraction_algorithms'], slots: 2 } }),
    station
  );
  const extraction = candidates.find((c) => c.targetRef.includes('extraction_algorithms'));
  assert.equal(extraction, undefined, 'started research should be excluded');
});

// ---------------------------------------------------------------------------
// Adaptive category weights
// ---------------------------------------------------------------------------

test('a prolonged saving goal loses weight until a research goal takes over', () => {
  const saving = cand({ goalType: 'increase_capacity', targetRef: 'station:a', commitment: 25 });
  const research = cand({
    goalType: 'research_technology',
    targetRef: 'tech:x',
    category: 'research',
  });
  const active = { goalType: saving.goalType, targetRef: saving.targetRef };
  let weights = categoryWeightsFor('industrialist', null);
  assert.equal(
    selectGoal([saving, research], 'industrialist', active, weights).selected?.goalType,
    saving.goalType
  );

  let intervals = 0;
  while (
    selectGoal([saving, research], 'industrialist', active, weights).selected?.goalType ===
    saving.goalType
  ) {
    weights = adaptCategoryWeights(weights, 'industrialist', [
      { goalType: 'increase_capacity', signal: 'saving' },
    ]);
    intervals += 1;
    saving.commitment = activeGoalCommitment(intervals * 60_000);
    assert.ok(intervals < 60, 'saving pressure must eventually allow a switch');
  }
  assert.ok(intervals > 5, 'hysteresis still protects the goal for several intervals');
  assert.ok(weights.economy >= 0.4);
});

test('outcomes shift weights and they revert toward the profile start weights', () => {
  const base = CATEGORY_WEIGHTS.pioneer;
  const completed = adaptCategoryWeights(base, 'pioneer', [
    { goalType: 'research_technology', signal: 'complete' },
  ]);
  assert.ok(completed.research > base.research);
  const released = adaptCategoryWeights(base, 'pioneer', [
    { goalType: 'raid', signal: 'released' },
  ]);
  assert.ok(released.conflict < base.conflict);

  let drifted = { ...base, research: 2 };
  for (let i = 0; i < 200; i += 1) drifted = adaptCategoryWeights(drifted, 'pioneer', []);
  assert.ok(Math.abs(drifted.research - base.research) < 0.05);
  assert.deepEqual(categoryWeightsFor('pioneer', { research: Number.NaN }), base);
});

// ---------------------------------------------------------------------------
// Goal outcome and switching
// ---------------------------------------------------------------------------

import { activeRaidBlocks, chooseGoalStep, goalOutcome } from '../../src/services/bot/bot.js';
import { determineNextStep } from '../../src/services/bot/goal-lifecycle.js';
import {
  generateRaidCandidates,
  generateRetaliateCandidates,
  stepRetaliate,
} from '../../src/services/bot/goals/conflict.js';
import { stepBuildStrikeForce, stepFortifyStation } from '../../src/services/bot/goals/military.js';
import { getBuilding, researchDefinitions } from '@orions-frontier/game-config';
import type { CombatReport, ResourceKey } from '@orions-frontier/shared';

const foreignStation = (id: string, ownerId: string) => ({
  id,
  name: 'Target',
  x: 100,
  y: 0,
  chunkX: 0,
  chunkY: 0,
  ownerType: 'player' as const,
  ownerId,
  ownerName: 'owner',
  allianceTag: null,
  isOwn: false,
  scanned: true,
  integrity: null,
  coreProtected: null,
  visualProfile: {
    scaleTier: 1 as const,
    modules: {
      core: 0 as const,
      shipyard: 0 as const,
      warehouse: 0 as const,
      scanner: 0 as const,
      dock: 0 as const,
      hangar: 0 as const,
      laboratory: 0 as const,
    },
    defense: {
      armor_plating: 0 as const,
      guardian_cannon: 0 as const,
      defense_drones: 0 as const,
      minefield: 0 as const,
    },
    traffic: { civilian: 0 as const, military: 0 as const },
  },
});

const combatReport = (
  attackerUserId: string,
  defenderUserId: string,
  createdAt: Date
): CombatReport => ({
  id: `report-${attackerUserId}`,
  attackerStationId: 'attacker-station',
  defenderStationId: 'defender-station',
  attackerUserId,
  defenderUserId,
  side: 'defender',
  attackerFleet: null,
  attackerAmount: null,
  attackerShipAttack: null,
  attacker: null,
  defender: { userName: 'Pilot', allianceTag: null, stationName: 'Station', x: 0, y: 0 },
  attackerLosses: 0,
  defenderLosses: 0,
  attackerShipLosses: null,
  defenderShipLosses: null,
  winner: 'attacker',
  loot: {},
  bombersShotDown: 0,
  targetHit: false,
  integrityDamage: 0,
  defenderIntegrity: null,
  coreProtected: null,
  stationDestroyed: false,
  bombTarget: null,
  levelsLost: 0,
  buildingDamage: null,
  returnTripId: null,
  scouting: null,
  status: 'resolved',
  arrivesAt: createdAt.toISOString(),
  createdAt: createdAt.toISOString(),
  resolvedAt: createdAt.toISOString(),
});

test('a goal is released after five blocked intervals and a protected target is remembered', () => {
  const now = new Date('2026-01-01T00:00:00.000Z');
  const goal = { goalType: 'raid' as const, targetRef: 'station:target-1' };
  const blocked = { type: 'blocked' as const, action: 'blocked', reason: 'No source' };
  const controller = {
    activeGoalType: goal.goalType,
    activeGoalTarget: goal.targetRef,
    blockedCount: 3,
    goalStartedAt: new Date(0),
    raidBlockedOwners: {},
  };

  const fourth = goalOutcome(controller, goal, blocked, now);
  assert.equal(fourth.update.blockedCount, 4);
  assert.equal(fourth.update.activeGoalType, 'raid');
  assert.deepEqual(fourth.update.goalStartedAt, new Date(0));

  const fifth = goalOutcome({ ...controller, blockedCount: 4 }, goal, blocked, now);
  assert.equal(fifth.update.activeGoalType, null);
  assert.equal(fifth.update.blockedCount, 0);
  assert.equal(fifth.result.action, 'blocked');
  assert.match(fifth.result.reason, /released after 5 blocked intervals/);

  // A blocked first step of another goal starts its own count.
  const other = goalOutcome(
    { ...controller, blockedCount: 4 },
    { ...goal, targetRef: 'station:x' },
    blocked,
    now
  );
  assert.equal(other.update.blockedCount, 1);
  assert.deepEqual(other.update.goalStartedAt, now);

  const protectedTarget = goalOutcome(
    controller,
    { ...goal, ownerId: 'owner-1' },
    { type: 'blocked', action: 'blocked', reason: 'Target protected', retryAfterMs: 60_000 },
    now
  );
  assert.equal(protectedTarget.update.activeGoalType, null);
  assert.deepEqual(protectedTarget.update.raidBlockedOwners, {
    'owner-1': new Date(now.getTime() + 60_000).toISOString(),
  });
});

test('two rejected raids block both owners', () => {
  const now = new Date('2026-01-01T00:00:00.000Z');
  const rejected = {
    type: 'waiting' as const,
    action: 'waiting',
    reason: 'Target account is protected from attacks',
    retryAfterMs: 60_000,
  };
  const controller = {
    activeGoalType: null,
    activeGoalTarget: null,
    blockedCount: 0,
    goalStartedAt: null,
    raidBlockedOwners: { 'owner-old': new Date(now.getTime() - 1).toISOString() },
  };
  const first = goalOutcome(
    controller,
    { goalType: 'raid', targetRef: 'station:station-a', ownerId: 'owner-a' },
    rejected,
    now
  );
  const second = goalOutcome(
    { ...controller, raidBlockedOwners: first.update.raidBlockedOwners! },
    { goalType: 'retaliate', targetRef: 'user:owner-b', ownerId: 'owner-b' },
    rejected,
    now
  );
  const blocks = second.update.raidBlockedOwners!;
  assert.deepEqual(Object.keys(blocks).sort(), ['owner-a', 'owner-b']);

  const station = baseStation({
    fleets: [{ spacecraftKey: 'javelin', amount: 3, lockedAmount: 0 }],
  });
  const state = baseState(station, {
    visibleStations: [
      foreignStation('station-a', 'owner-a'),
      foreignStation('station-b', 'owner-b'),
    ],
    combatReports: [
      combatReport('owner-a', 'bot-1', new Date(now.getTime() - 3_600_000)),
      combatReport('owner-b', 'bot-1', new Date(now.getTime() - 3_600_000)),
    ],
  });
  assert.equal(generateRaidCandidates(state, 'warlord').length, 2);
  assert.equal(generateRetaliateCandidates(state, 'warlord').length, 2);

  const blocked = {
    ...state,
    blockedRaidOwners: new Set(Object.keys(activeRaidBlocks(blocks, now))),
  };
  assert.equal(generateRaidCandidates(blocked, 'warlord').length, 0);
  assert.equal(generateRetaliateCandidates(blocked, 'warlord').length, 0);
  // Both blocks lapse once their hour is over.
  assert.deepEqual(activeRaidBlocks(blocks, new Date(now.getTime() + 60_000)), {});
});

test('a waiting goal gives way to another goal only once its commitment has faded', async () => {
  // The only defense upgrades already, so fortify waits and is no longer a candidate.
  const station = baseStation({
    defense: [
      {
        upgradeKey: 'armor_plating',
        level: 1,
        peakLevel: 1,
        upgradeEndsAt: new Date('2026-01-02'),
      },
    ],
  });
  const state = baseState(station);
  const fortify = {
    activeGoalType: 'fortify_station' as const,
    activeGoalTarget: 'station:station-1',
  };
  const weights = categoryWeightsFor('industrialist', null);

  const committed = await chooseGoalStep(
    state,
    'industrialist',
    { ...fortify, goalStartedAt: state.now, lastProgressAt: null },
    weights,
    state.now
  );
  assert.ok(committed.goal);
  assert.equal(committed.goal.goalType, 'fortify_station');
  assert.equal(committed.step.type, 'waiting');

  const faded = await chooseGoalStep(
    state,
    'industrialist',
    { ...fortify, goalStartedAt: new Date(0), lastProgressAt: null },
    weights,
    state.now
  );
  assert.ok(faded.goal);
  assert.notEqual(faded.goal.goalType, 'fortify_station');
});

test('fortify waits while any defense upgrade runs', async () => {
  const station = baseStation({
    defense: [
      {
        upgradeKey: 'armor_plating',
        level: 1,
        peakLevel: 1,
        upgradeEndsAt: new Date('2026-01-02'),
      },
      { upgradeKey: 'guardian_cannon', level: 0, peakLevel: 0, upgradeEndsAt: null },
    ],
  });
  const result = await stepFortifyStation(
    baseState(station),
    station,
    'station:station-1',
    'warlord'
  );
  assert.equal(result.type, 'waiting');
});

test('a full Hangar at its maximum level neither offers nor loops a strike force', async () => {
  const station = baseStation({
    buildings: baseStation().buildings.map((building) =>
      building.buildingKey === 'shipyard'
        ? { ...building, level: 2 }
        : building.buildingKey === 'hangar'
          ? { ...building, level: getBuilding('hangar').maxLevel }
          : building
    ),
    research: { weapons: 1 },
    fleets: [{ spacecraftKey: 'hammer', amount: 1_000, lockedAmount: 0 }],
  });
  const state = baseState(station);
  assert.equal(generateBuildStrikeForceCandidate(state, station), null);
  const result = await stepBuildStrikeForce(state, station, 'station:station-1', 'warlord');
  assert.equal(result.type, 'blocked');
});

test('a bot plans miners by the Dock and warships by the Hangar', async () => {
  const station = (moles: number, merlins: number) =>
    baseStation({
      storageCapacity: 10_000,
      resources: { carbon: 5_000, titanium: 5_000, hydrogenium: 5_000 },
      buildings: shipyardAt(2),
      research: { weapons: 1 },
      fleets: [
        { spacecraftKey: 'mole', amount: moles, lockedAmount: 0 },
        { spacecraftKey: 'merlin', amount: merlins, lockedAmount: 0 },
      ],
    });
  const capacityTarget = (own: StationSnapshot) =>
    generateIncreaseCapacityCandidate(baseState(own), own)?.targetRef;

  // 22 crew places in the Dock, 20 in the Hangar at level 1.
  const fullDock = station(11, 0);
  assert.equal(capacityTarget(fullDock), 'station:station-1:dock');
  const strike = await stepBuildStrikeForce(
    baseState(fullDock),
    fullDock,
    'station:station-1',
    'warlord'
  );
  assert.equal(strike.type, 'success');
  assert.equal(strike.intent.type, 'build_spacecraft');
  assert.equal(strike.intent.spacecraftKey, 'merlin');

  const fullHangar = station(1, 20);
  assert.equal(capacityTarget(fullHangar), 'station:station-1:hangar');
  const income = await stepIncreaseIncome(baseState(fullHangar), fullHangar, 'warlord');
  assert.equal(income.type, 'success');
  assert.equal(income.intent.type, 'build_spacecraft');
  assert.equal(income.intent.spacecraftKey, 'mole');
});

import { estimateDefenseScore } from '../../src/services/bot/conflict-intel.js';
import { isEligibleAttackSource } from '../../src/services/bot/goals/conflict.js';

test('a warlord builds Merlins until it can raid the weakest visible station', () => {
  const visible = foreignStation('target-1', 'player-2');
  const target = {
    ...visible,
    visualProfile: {
      ...visible.visualProfile,
      defense: { ...visible.visualProfile.defense, armor_plating: 2 as const },
    },
  };
  const withMerlins = (amount: number) =>
    baseStation({
      buildings: shipyardAt(2).map((building) =>
        building.buildingKey === 'hangar' ? { ...building, level: 5 } : building
      ),
      research: { weapons: 1 },
      fleets: [{ spacecraftKey: 'merlin', amount, lockedAmount: 0 }],
    });
  const stateWith = (station: StationSnapshot) => baseState(station, { visibleStations: [target] });
  // Armor Plating tier 2 counts as level 9, estimated 192 defense.
  // The fixed force of 80 attack (6 Merlins) cannot raid it after the warlord reserve.
  assert.equal(estimateDefenseScore(target.visualProfile), 192);
  const fixedForce = withMerlins(6);
  assert.equal(generateBuildStrikeForceCandidate(stateWith(fixedForce), fixedForce), null);
  assert.equal(
    isEligibleAttackSource(stateWith(fixedForce), fixedForce, 'target-1', 'warlord'),
    false
  );
  assert.notEqual(
    generateBuildStrikeForceCandidate(stateWith(fixedForce), fixedForce, 'warlord'),
    null
  );

  let amount = 6;
  for (; amount < 100; amount += 1) {
    const station = withMerlins(amount);
    if (!generateBuildStrikeForceCandidate(stateWith(station), station, 'warlord')) break;
    assert.equal(isEligibleAttackSource(stateWith(station), station, 'target-1', 'warlord'), false);
  }
  const strikeForce = withMerlins(amount);
  assert.equal(
    isEligibleAttackSource(stateWith(strikeForce), strikeForce, 'target-1', 'warlord'),
    true
  );
});

test('a Collector in the shipyard counts as owned for salvage', async () => {
  const station = baseStation({
    buildings: shipyardAt(2),
    research: { cargo_compression: 2 },
    builds: [{ spacecraftKey: 'collector', amount: 1 }],
  });
  const state = baseState(station, {
    visibleDebris: [{ id: 'debris-rich', x: 100, y: 0, resources: { astatine: 1_000 } }],
  });
  const [candidate] = generateSalvageCandidates(state, 'industrialist');
  assert.equal(candidate?.cost, 10);
  const result = await stepSalvage(state, station, 'debris:debris-rich', 'industrialist');
  assert.equal(result.type, 'waiting');
});

test('retaliation waits for its launched attack and skips a protected attacker', async () => {
  const now = new Date('2026-01-01T00:00:00.000Z');
  const report = combatReport('opponent-1', 'bot-1', new Date(now.getTime() - 2 * 3_600_000));
  const launched = baseStation({
    fleets: [{ spacecraftKey: 'javelin', amount: 3, lockedAmount: 3 }],
    combatMissions: [
      { id: 'mission-1', defenderStationId: 'target-1', status: 'traveling', createdAt: now },
    ],
  });
  const state = baseState(launched, {
    visibleStations: [foreignStation('target-1', 'opponent-1')],
    combatReports: [report],
  });
  const result = await determineNextStep(state, 'warlord', 'retaliate', 'user:opponent-1');
  assert.equal(result.type, 'waiting');

  const docked = baseStation({
    fleets: [{ spacecraftKey: 'javelin', amount: 3, lockedAmount: 0 }],
  });
  const dockedState = baseState(docked, {
    visibleStations: [foreignStation('target-1', 'opponent-1')],
    combatReports: [report],
  });
  assert.equal(generateRetaliateCandidates(dockedState, 'warlord').length, 1);
  assert.equal(
    generateRetaliateCandidates(
      { ...dockedState, blockedRaidOwners: new Set(['opponent-1']) },
      'warlord'
    ).length,
    0
  );
  assert.equal(
    (await stepRetaliate(dockedState, docked, 'user:opponent-1', 'warlord')).type,
    'success'
  );
});

test('only a warlord a player attacked first strikes back with bombers', async () => {
  const now = new Date('2026-01-01T00:00:00.000Z');
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
  const station = baseStation({
    fleets: [
      { spacecraftKey: 'merlin', amount: 40, lockedAmount: 0 },
      { spacecraftKey: 'hammer', amount: 3, lockedAmount: 1 },
    ],
  });
  const attacked = combatReport('opponent-1', 'bot-1', ago(8));
  const target = foreignStation('target-1', 'opponent-1');
  const strike = async (
    profile: Parameters<typeof stepRetaliate>[3],
    overrides: Partial<GoalBotState> = {},
    step = stepRetaliate,
    targetRef = 'user:opponent-1'
  ) => {
    const state = baseState(station, {
      visibleStations: [target],
      combatReports: [attacked],
      ...overrides,
    });
    const result = await step(state, station, targetRef, profile);
    assert.ok(result.type === 'success' && result.intent.type === 'start_attack', result.type);
    return [result.intent.fleet['hammer'] ?? 0, result.intent.bombTarget];
  };
  const { visualProfile } = target;
  const unarmed = {
    ...target,
    visualProfile: {
      ...visualProfile,
      modules: { ...visualProfile.modules, core: 3 as const, warehouse: 2 as const },
      defense: { armor_plating: 0, guardian_cannon: 0, defense_drones: 0, minefield: 0 } as const,
    },
  };
  const defended = {
    ...unarmed,
    visualProfile: {
      ...unarmed.visualProfile,
      defense: { ...unarmed.visualProfile.defense, armor_plating: 1 as const },
    },
  };
  assert.deepEqual(await strike('warlord', { visibleStations: [defended] }), [
    2,
    'station_defense',
  ]);
  assert.deepEqual(await strike('warlord', { visibleStations: [unarmed] }), [2, 'warehouse']);

  const none = [0, undefined];
  assert.deepEqual(await strike('industrialist'), none);
  assert.deepEqual(await strike('warlord', {}, stepRaid, 'station:target-1'), none, 'a raid');
  const began = combatReport('bot-1', 'opponent-1', ago(30));
  assert.deepEqual(await strike('warlord', { combatReports: [attacked, began] }), none);
  // An attack counts for 48 hours, for the bombers and for striking back at all.
  for (const [hours, hammers, goals] of [
    [48, 2, 1],
    [48.01, 0, 0],
  ] as const) {
    const combatReports = [combatReport('opponent-1', 'bot-1', ago(hours))];
    assert.equal((await strike('warlord', { combatReports }))[0], hammers, `${hours} h`);
    const state = baseState(station, { visibleStations: [target], combatReports });
    assert.equal(generateRetaliateCandidates(state, 'warlord').length, goals, `${hours} h`);
  }
  const bot = { ...target, ownerType: 'bot' as const };
  assert.deepEqual(await strike('warlord', { visibleStations: [bot] }), none);
});

test('a raid completes only after the bot attacked, not after being attacked', async () => {
  const now = new Date('2026-01-01T00:00:00.000Z');
  const station = baseStation({
    fleets: [{ spacecraftKey: 'javelin', amount: 3, lockedAmount: 0 }],
  });
  const recent = new Date(now.getTime() - 10 * 60_000);
  const attacked = baseState(station, {
    visibleStations: [foreignStation('target-1', 'opponent-1')],
    combatReports: [combatReport('opponent-1', 'bot-1', recent)],
  });
  assert.equal((await stepRaid(attacked, station, 'station:target-1', 'warlord')).type, 'waiting');

  const attackedByBot = {
    ...attacked,
    combatReports: [combatReport('bot-1', 'opponent-1', recent)],
  };
  assert.equal(
    (await stepRaid(attackedByBot, station, 'station:target-1', 'warlord')).type,
    'complete'
  );

  // Another own station still attacking the target keeps the raid waiting.
  const attacking = baseStation({
    id: 'station-2',
    combatMissions: [
      { id: 'mission-1', defenderStationId: 'target-1', status: 'traveling', createdAt: now },
    ],
  });
  const busy = { ...attacked, combatReports: [], ownStations: [station, attacking] };
  assert.equal((await stepRaid(busy, station, 'station:target-1', 'warlord')).type, 'waiting');
});

test('bot colonies carry the callsign with a Roman numeral', () => {
  assert.equal(colonyName([{ name: 'Pulsar-53' }]), 'Pulsar-53 II');
  assert.equal(colonyName([{ name: 'Pulsar-53' }, { name: 'Pulsar-53 II' }]), 'Pulsar-53 III');
  assert.equal(colonyName(Array.from({ length: 8 }, () => ({ name: 'Vega-10' }))), 'Vega-10 IX');
});

import { generateOnboardingCandidate } from '../../src/services/bot/goals/onboarding.js';
import { generateEconomicCandidates } from '../../src/services/bot/goals/economy.js';

test('the current beginner mission outranks every other goal and steps toward it', async () => {
  const station = baseStation({
    resources: { carbon: 1_400, titanium: 300, hydrogenium: 1_400 },
    fleets: [{ spacecraftKey: 'mole', amount: 1, lockedAmount: 1 }],
    miningAssignments: [
      {
        id: 'assignment-1',
        asteroidId: 'asteroid-1',
        spacecraftKey: 'mole',
        assignedAmount: 1,
        recallRequestedAmount: 0,
        status: 'mining',
      },
    ],
  });
  const state = baseState(station, { onboarding: { key: 'warehouse_2', done: false } });
  const onboarding = generateOnboardingCandidate(state);
  assert.ok(onboarding);
  for (const profile of ['industrialist', 'pioneer', 'technocrat', 'warlord'] as const) {
    assert.equal(
      selectGoal([...generateEconomicCandidates(state, profile), onboarding], profile, null)
        .selected?.goalType,
      'onboarding_mission'
    );
  }
  const step = await determineNextStep(
    state,
    'warlord',
    'onboarding_mission',
    onboarding.targetRef
  );
  assert.ok(step.type === 'success');
  assert.deepEqual(step.intent, {
    type: 'upgrade_building',
    stationId: station.id,
    buildingKey: 'warehouse',
  });

  // A done mission waits for its claim and adds no goal; the bound goal completes.
  const done = baseState(station, { onboarding: { key: 'warehouse_2', done: true } });
  assert.equal(generateOnboardingCandidate(done), null);
  assert.equal(
    (await determineNextStep(done, 'warlord', 'onboarding_mission', onboarding.targetRef)).type,
    'complete'
  );
});

test('a research mission starts the first missing prerequisite', async () => {
  const station = baseStation();
  const state = baseState(station, { onboarding: { key: 'long_range_survey', done: false } });
  const step = await determineNextStep(
    state,
    'pioneer',
    'onboarding_mission',
    `station:${station.id}:long_range_survey`
  );
  assert.ok(step.type === 'success' && step.intent.type === 'start_research');
  assert.equal(step.intent.technologyKey, 'ion_propulsion');
});

test('spread miners recalls one of two miners on the same resource, then sends it elsewhere', async () => {
  const visibleAsteroids = [
    {
      id: 'titanium-near',
      x: 50,
      y: 0,
      size: 'small' as const,
      kind: 'asteroid' as const,
      remainingByResource: { titanium: 4_000 },
      remainingAmount: 4_000,
    },
    {
      id: 'carbon-far',
      x: 600,
      y: 0,
      size: 'small' as const,
      kind: 'asteroid' as const,
      remainingByResource: { carbon: 4_000 },
      remainingAmount: 4_000,
    },
  ];
  const station = baseStation({
    fleets: [{ spacecraftKey: 'mole', amount: 2, lockedAmount: 2 }],
    miningAssignments: [
      {
        id: 'assignment-1',
        asteroidId: 'titanium-near',
        spacecraftKey: 'mole',
        assignedAmount: 2,
        recallRequestedAmount: 0,
        status: 'mining',
      },
    ],
  });
  const onboarding = { key: 'spread_miners' as const, done: false };
  const step = await determineNextStep(
    baseState(station, { visibleAsteroids, onboarding }),
    'industrialist',
    'onboarding_mission',
    `station:${station.id}:spread_miners`
  );
  assert.equal(step.type === 'success' && step.intent.type, 'recall_miner');

  const docked = baseStation({
    ...station,
    fleets: [{ spacecraftKey: 'mole', amount: 2, lockedAmount: 1 }],
    miningAssignments: [{ ...station.miningAssignments[0]!, assignedAmount: 1 }],
  });
  assert.equal(
    selectBestAsteroid(baseState(docked, { visibleAsteroids }), docked, 'mole')?.id,
    'carbon-far'
  );
});
