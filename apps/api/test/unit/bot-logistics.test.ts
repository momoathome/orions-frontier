import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GoalBotState, StationSnapshot } from '../../src/services/bot/goal-state.js';
import { balanceStations } from '../../src/services/bot/goals/logistics.js';

const station = (id: string, overrides: Partial<StationSnapshot> = {}): StationSnapshot => ({
  id,
  name: id,
  x: 0,
  y: 0,
  sectorId: 'sector-1',
  sectorX: 0,
  sectorY: 0,
  createdAt: new Date(0),
  storageCapacity: 5_000,
  resources: { carbon: 1_000, titanium: 1_000, hydrogenium: 1_000 },
  buildings: [
    { buildingKey: 'shipyard', level: 4, upgradeEndsAt: null },
    { buildingKey: 'hangar', level: 3, upgradeEndsAt: null },
  ],
  defense: [],
  fleets: [],
  builds: [],
  research: { colony_logistics: 1 },
  miningAssignments: [],
  trips: [],
  missions: [],
  combatMissions: [],
  ...overrides,
});

const state = (stations: StationSnapshot[]): GoalBotState => ({
  userId: 'bot-1',
  strength: 'strong',
  influence: new Map(),
  now: new Date('2026-01-01T00:00:00.000Z'),
  completedExpeditions: 0,
  dronePriceBaseAt: null,
  ownStations: stations,
  visibleAsteroids: [],
  visibleStations: [],
  visibleDebris: [],
  combatReports: [],
  conflictDiagnostics: { protectedOwnerIds: [] },
  research: { levels: { colony_logistics: 1 }, active: [], slots: 1 },
});

test('a bot with one station never ships or builds freighters', () => {
  assert.equal(balanceStations(state([station('home')])), null);
});

test('a bot with two stations builds one Courier first', () => {
  const result = balanceStations(state([station('home'), station('colony')]));
  assert.ok(result?.type === 'success');
  assert.deepEqual(result.intent, {
    type: 'build_spacecraft',
    stationId: 'home',
    spacecraftKey: 'courier',
    amount: 1,
  });
  // A Courier in the queue is enough.
  const building = station('home', { builds: [{ spacecraftKey: 'courier', amount: 1 }] });
  assert.equal(balanceStations(state([building, station('colony')])), null);
});

test('surplus flies to the station short of it, down to half of each storage', () => {
  const home = station('home', {
    resources: { carbon: 4_000, titanium: 1_000 },
    fleets: [{ spacecraftKey: 'courier', amount: 3, lockedAmount: 0 }],
  });
  const colony = station('colony', { resources: { carbon: 200, titanium: 1_000 } });
  const result = balanceStations(state([home, colony]));
  assert.ok(result?.type === 'success');
  assert.deepEqual(result.intent, {
    type: 'start_transport',
    stationId: 'home',
    targetStationId: 'colony',
    spacecraftKey: 'courier',
    amount: 3,
    cargo: { carbon: 1_500 },
    warpFuel: undefined,
  });
  // One transport on the way is enough until it lands.
  const busy = {
    ...home,
    trips: [
      {
        id: 'trip-1',
        purpose: 'transport',
        status: 'traveling',
        arrivesAt: new Date(),
        toId: 'colony',
      },
    ],
  };
  assert.equal(balanceStations(state([busy, colony])), null);
});
