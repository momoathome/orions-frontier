import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateResearchCost, warpCost } from '@orions-frontier/game-config';
import type { ResearchLevels } from '@orions-frontier/shared';
import { checkUrgentMaintenance, intentCosts } from '../../src/services/bot/goal-lifecycle.js';
import type { GoalBotState, RaidPlan, StationSnapshot } from '../../src/services/bot/goal-state.js';
import { balanceStations } from '../../src/services/bot/goals/logistics.js';
import { loadRaidPlans } from '../../src/services/bot/goals/raid-plan.js';
import { generateResearchCandidates } from '../../src/services/bot/goals/research.js';
import { incomePerHour, sendMiners } from '../../src/services/bot/goals/shared.js';
import { flightFuel } from '../../src/services/bot/goals/warp.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');
const WARP_RESEARCH: ResearchLevels = { long_range_survey: 1, ion_propulsion: 3, warp_drive: 1 };
const MOLE_CREW = 2;

const station = (overrides: Partial<StationSnapshot> = {}): StationSnapshot => ({
  id: 'home',
  name: 'Home',
  x: 0,
  y: 0,
  sectorId: 'sector-1',
  sectorX: 0,
  sectorY: 0,
  createdAt: new Date(0),
  storageCapacity: 10_000,
  resources: { carbon: 1_000, titanium: 4_000, hydrogenium: 4_000 },
  buildings: [
    { buildingKey: 'hangar', level: 5, upgradeEndsAt: null },
    { buildingKey: 'laboratory', level: 10, upgradeEndsAt: null },
  ],
  defense: [],
  fleets: [{ spacecraftKey: 'mole', amount: 3, lockedAmount: 0 }],
  builds: [],
  research: WARP_RESEARCH,
  miningAssignments: [],
  trips: [],
  missions: [],
  combatMissions: [],
  ...overrides,
});

const state = (
  own: StationSnapshot,
  distance: number,
  overrides: Partial<GoalBotState> = {}
): GoalBotState => ({
  userId: 'bot-1',
  strength: 'weak',
  influence: new Map(),
  now: NOW,
  completedExpeditions: 0,
  dronePriceBaseAt: null,
  ownStations: [own],
  visibleAsteroids: [
    {
      id: 'rock',
      x: distance,
      y: 0,
      size: 'large',
      kind: 'asteroid',
      remainingByResource: { carbon: 100_000 },
      remainingAmount: 100_000,
    },
  ],
  visibleStations: [],
  visibleDebris: [],
  combatReports: [],
  conflictDiagnostics: { protectedOwnerIds: [] },
  research: { levels: own.research, active: [], slots: 1 },
  ...overrides,
});

const sentWith = (given: GoalBotState) => {
  const sent = sendMiners(given, given.ownStations[0]!, 'mole', 'test');
  assert.ok(sent?.intent.type === 'assign_miner');
  return sent.intent;
};

test('miners warp to a near asteroid for the price a player pays, and not to a far one', () => {
  const near = sentWith(state(station(), 1_000));
  assert.equal(near.warpFuel, warpCost(1_000, MOLE_CREW * near.amount, 2));
  assert.equal(sentWith(state(station(), 6_000)).warpFuel, undefined);
  // Without the research there is nothing to decide.
  assert.equal(sentWith(state(station({ research: {} }), 1_000)).warpFuel, undefined);
});

test('warp never touches what the goal saves for, nor Hydrogenium that would run out', () => {
  const saving = new Map([['home', [{ resourceKey: 'hydrogenium' as const, amount: 4_000 }]]]);
  const given = state(station(), 1_000, { savings: saving });
  assert.equal(sentWith(given).warpFuel, undefined);
  assert.equal(
    flightFuel(given, given.ownStations[0]!, {
      distance: 8_000,
      speed: 60,
      crew: 10,
      legs: 1,
      urgent: true,
    }),
    undefined
  );
  // Enough for the first round trip, but not until the next visit in four hours.
  const first = warpCost(1_000, MOLE_CREW, 2);
  const short = station({ resources: { carbon: 1_000, titanium: 4_000, hydrogenium: first } });
  assert.equal(sentWith(state(short, 1_000)).warpFuel, undefined);
});

test('a group from before the research is recalled once, and only if it docks during the visit', async () => {
  const group = {
    id: 'group',
    asteroidId: 'rock',
    spacecraftKey: 'mole',
    assignedAmount: 3,
    recallRequestedAmount: 0,
    status: 'returning',
    warp: false,
  };
  const given = (warp: boolean, docksInMinutes: number) =>
    state(
      station({
        fleets: [{ spacecraftKey: 'mole', amount: 3, lockedAmount: 3 }],
        miningAssignments: [{ ...group, warp }],
        trips: [
          {
            id: 'trip',
            assignmentId: 'group',
            purpose: 'mining_return',
            status: 'traveling',
            arrivesAt: new Date(NOW.getTime() + docksInMinutes * 60_000),
            toId: 'home',
          },
        ],
      }),
      1_000,
      { visitEndsAt: new Date(NOW.getTime() + 10 * 60_000) }
    );
  const recall = await checkUrgentMaintenance(given(false, 5));
  assert.ok(recall?.type === 'success' && recall.intent.type === 'recall_miner');
  assert.equal(recall.intent.amount, 3);
  assert.equal(await checkUrgentMaintenance(given(false, 30)), null);
  assert.equal(await checkUrgentMaintenance(given(true, 5)), null);
});

test('income counts the Hydrogenium burnt, and Warp Drive is worth what it adds', () => {
  const group = {
    id: 'group',
    asteroidId: 'rock',
    spacecraftKey: 'mole',
    assignedAmount: 20,
    recallRequestedAmount: 0,
    status: 'returning',
  };
  const income = (warp: boolean) => {
    const own = station({ miningAssignments: [{ ...group, warp }] });
    return incomePerHour(state(own, 1_000), own);
  };
  assert.ok((income(true).carbon ?? 0) > (income(false).carbon ?? 0));
  assert.ok((income(true).hydrogenium ?? 0) < 0);
  assert.equal(income(false).hydrogenium, undefined);

  const before: ResearchLevels = { long_range_survey: 1, ion_propulsion: 3 };
  const score = (distance: number) => {
    const costs = calculateResearchCost('warp_drive', 1);
    const own = station({
      research: before,
      storageCapacity: 1_000_000,
      resources: Object.fromEntries(costs.map((cost) => [cost.resourceKey, cost.amount * 2])),
      miningAssignments: [
        { ...group, assignedAmount: 300 },
        { ...group, id: 'fuel', asteroidId: 'fuel-rock', assignedAmount: 300 },
      ],
    });
    const given = state(own, distance);
    given.visibleAsteroids.push({
      ...given.visibleAsteroids[0]!,
      id: 'fuel-rock',
      remainingByResource: { hydrogenium: 100_000 },
    });
    const found = generateResearchCandidates(given, own).find(({ targetRef }) =>
      targetRef.includes(':warp_drive:')
    );
    return found?.baseNeed ?? 0;
  };
  assert.ok(score(1_000) > score(6_000), `${score(1_000)} > ${score(6_000)}`);
});

test('long flights warp like in the dialogs of the players, short ones only if urgent', () => {
  const own = station();
  const flight = { speed: 60, crew: 10, legs: 1 as const };
  const fuel = (distance: number, urgent = false) =>
    flightFuel(state(own, 1_000), own, { ...flight, distance, urgent });
  assert.equal(fuel(8_000), warpCost(8_000, 10, 1));
  assert.equal(fuel(500), undefined);
  assert.equal(fuel(500, true), warpCost(500, 10, 1));
});

test('a transport pays its fuel besides the Hydrogenium it carries', () => {
  const from = station({
    resources: { carbon: 5_000, titanium: 5_000, hydrogenium: 8_000 },
    fleets: [{ spacecraftKey: 'courier', amount: 1, lockedAmount: 0 }],
  });
  const to = station({ id: 'colony', x: 9_000, resources: { carbon: 5_000, titanium: 5_000 } });
  const given = state(from, 1_000, { ownStations: [from, to] });
  const shipped = balanceStations(given);
  assert.ok(shipped?.type === 'success' && shipped.intent.type === 'start_transport');
  assert.equal(shipped.intent.warpFuel, warpCost(9_000, 2, 2));
  const spent = intentCosts(given, shipped.intent)
    .filter(({ resourceKey }) => resourceKey === 'hydrogenium')
    .reduce((sum, { amount }) => sum + amount, 0);
  assert.equal(spent, (shipped.intent.cargo.hydrogenium ?? 0) + warpCost(9_000, 2, 2));
});

test('a raid warps if it still pays, and not if the fuel eats the loot', async () => {
  const own = station({
    resources: { hydrogenium: 9_000 },
    fleets: [{ spacecraftKey: 'merlin', amount: 60, lockedAmount: 0 }],
  });
  const target: GoalBotState['visibleStations'][number] = {
    id: 'target',
    name: 'Target',
    x: 5_000,
    y: 0,
    chunkX: 0,
    chunkY: 0,
    ownerType: 'bot',
    ownerId: 'other',
    ownerName: 'other',
    allianceTag: null,
    isOwn: false,
    scanned: true,
    integrity: null,
    visualProfile: {
      scaleTier: 1,
      modules: { core: 0, shipyard: 0, warehouse: 0, scanner: 0, hangar: 0, laboratory: 0 },
      defense: { armor_plating: 0, guardian_cannon: 0, defense_drones: 0, minefield: 0 },
      traffic: { civilian: 0, military: 0 },
    },
  };
  const plan = async (carbon: number): Promise<RaidPlan> => {
    const plans = await loadRaidPlans(
      state(own, 1_000, { visibleStations: [target] }),
      'warlord',
      () =>
        Promise.resolve({
          winChance: 'high',
          loot: { carbon: { min: carbon, max: carbon } },
          basis: 'scanner',
        })
    );
    return plans.get('target')!;
  };
  const rich = await plan(50_000);
  assert.equal(rich.warpFuel, warpCost(5_000, rich.fleet['merlin']!, 2));
  assert.equal((await plan(1_500)).warpFuel, undefined);
});
