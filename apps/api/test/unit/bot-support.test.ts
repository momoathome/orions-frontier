import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requireSpacecraft, WARP, warpCost } from '@orions-frontier/game-config';
import type { CombatReport } from '@orions-frontier/shared';
import { calcTravelHours } from '../../src/lib/travel.js';
import { chooseCompany, type Neighbor } from '../../src/services/bot/company.js';
import type {
  BotAlliance,
  GoalBotState,
  StationSnapshot,
} from '../../src/services/bot/goal-state.js';
import { stepHelpAlly } from '../../src/services/bot/goals/support.js';

const NOW = new Date('2026-01-10T00:00:00.000Z');
const HOUR = 3_600_000;
const later = (hours: number) => new Date(NOW.getTime() + hours * HOUR);
/** Hours a Merlin flies to the attacked ally without warp. */
const DISTANCE = 5_000;
const FLIGHT = calcTravelHours(DISTANCE, requireSpacecraft('merlin').speed);

const home = (overrides: Partial<StationSnapshot> = {}): StationSnapshot => ({
  id: 'home',
  name: 'Home',
  x: 0,
  y: 0,
  sectorId: 'sector-1',
  sectorX: 0,
  sectorY: 0,
  createdAt: new Date(0),
  storageCapacity: 10_000,
  resources: { hydrogenium: 4_000 },
  buildings: [],
  defense: [],
  fleets: [{ spacecraftKey: 'merlin', amount: 200, lockedAmount: 0 }],
  builds: [],
  research: {},
  // A station without miners counts as unstable and keeps a larger reserve.
  miningAssignments: [
    {
      id: 'a1',
      asteroidId: 'rock',
      spacecraftKey: 'mole',
      assignedAmount: 1,
      recallRequestedAmount: 0,
      status: 'active',
      warp: false,
    },
  ],
  trips: [],
  missions: [],
  combatMissions: [],
  ...overrides,
});

const state = (
  alliance: Partial<BotAlliance>,
  overrides: Partial<GoalBotState> = {},
  station = home()
): GoalBotState => ({
  userId: 'bot-1',
  strength: 'strong',
  influence: new Map(),
  now: NOW,
  completedExpeditions: 0,
  dronePriceBaseAt: null,
  ownStations: [station],
  visibleAsteroids: [],
  visibleStations: [],
  visibleDebris: [],
  combatReports: [],
  conflictDiagnostics: { protectedOwnerIds: [] },
  research: { levels: station.research, active: [], slots: 1 },
  alliance: {
    memberIds: new Set(['ally']),
    enemyIds: new Set(),
    attacks: [],
    fleets: [],
    ...alliance,
  },
  ...overrides,
});

const attack = (arrivesAt: Date) => ({
  stationId: 'ally-home',
  name: 'Ally',
  x: DISTANCE,
  y: 0,
  arrivesAt,
});
const fleetThere = {
  id: 'garrison',
  homeStationId: 'home',
  hostStationId: 'ally-home',
  hostStationName: 'Ally',
};

const shipsSent = (given: GoalBotState) => {
  const intent = stepHelpAlly(given, 'warlord')?.intent;
  return intent?.type === 'start_support' ? Object.values(intent.fleet)[0] : undefined;
};

test('each strength sends its share of the ships above the reserve to an attacked ally', () => {
  const attacks = [attack(later(FLIGHT * 2))];
  // 200 Merlins, of which a warlord keeps 15% at home.
  assert.equal(shipsSent(state({ attacks }, { strength: 'strong' })), 102);
  assert.equal(shipsSent(state({ attacks }, { strength: 'even' })), 51);
  assert.equal(shipsSent(state({ attacks }, { strength: 'weak' })), 17);
  assert.equal(shipsSent(state({ attacks }, { alliance: undefined })), undefined);
});

test('help comes only if it arrives first, at warp if it must', () => {
  const warpResearch = { long_range_survey: 1, ion_propulsion: 3, warp_drive: 1 };
  const attacks = [attack(later(FLIGHT * 0.9))];
  assert.equal(stepHelpAlly(state({ attacks }), 'warlord'), null);

  const warping = home({ research: warpResearch });
  // Ion Propulsion makes the flight shorter, so the time left is set by it.
  const tight = [attack(later(FLIGHT * 0.5))];
  const intent = stepHelpAlly(state({ attacks: tight }, {}, warping), 'warlord')?.intent;
  assert.ok(intent?.type === 'start_support');
  assert.equal(intent.warpFuel, warpCost(DISTANCE, 102, 1));
  const dry = home({ research: warpResearch, resources: { hydrogenium: 10 } });
  assert.equal(stepHelpAlly(state({ attacks: tight }, {}, dry), 'warlord'), null);
  const late = [attack(later((FLIGHT * 0.5) / WARP.SPEED))];
  assert.equal(stepHelpAlly(state({ attacks: late }, {}, warping), 'warlord'), null);
});

test('a bot answers an attack once, calls the fleet home after it and looks after itself first', () => {
  const attacks = [attack(later(FLIGHT * 2))];
  assert.equal(stepHelpAlly(state({ attacks, fleets: [fleetThere] }), 'warlord'), null);
  assert.deepEqual(stepHelpAlly(state({ fleets: [fleetThere] }), 'warlord')?.intent, {
    type: 'recall_support',
    stationId: 'home',
    garrisonId: 'garrison',
  });
  const underAttack: CombatReport = {
    id: 'attack-1',
    attackerStationId: '',
    defenderStationId: 'home',
    attackerUserId: '',
    defenderUserId: 'bot-1',
    side: 'defender',
    attackerFleet: null,
    attackerAmount: null,
    attackerShipAttack: null,
    attacker: null,
    defender: { userName: 'Bot', allianceTag: null, stationName: 'Home', x: 0, y: 0 },
    attackerLosses: 0,
    defenderLosses: 0,
    attackerShipLosses: null,
    defenderShipLosses: null,
    winner: null,
    loot: {},
    integrityDamage: 0,
    defenderIntegrity: null,
    stationDestroyed: false,
    scouting: null,
    status: 'traveling',
    arrivesAt: later(1).toISOString(),
    createdAt: NOW.toISOString(),
    resolvedAt: null,
    returnTripId: null,
  };
  assert.equal(stepHelpAlly(state({ attacks }, { combatReports: [underAttack] }), 'warlord'), null);
});

const neighbor = (userId: string, x: number, overrides: Partial<Neighbor> = {}): Neighbor => ({
  userId,
  strength: 'weak',
  joinedAt: later(-48),
  allianceLeftAt: null,
  x,
  y: 0,
  allianceId: null,
  founder: false,
  ...overrides,
});

test('a bot joins the nearest alliance with room, founds one for enough others, or stays alone', () => {
  const self = neighbor('self', 0);
  const choose = (...others: Neighbor[]) => chooseCompany(self, [self, ...others], NOW);
  const member = (id: string, x: number, allianceId: string, founder = false) =>
    neighbor(id, x, { allianceId, founder });

  assert.deepEqual(choose(member('f1', 9_000, 'far', true), member('f2', 4_000, 'near', true)), {
    join: 'near',
  });
  const full = [1, 2, 3, 4, 5].map((n) => member(`m${n}`, 4_000 + n, 'near'));
  assert.deepEqual(
    choose(member('f1', 9_000, 'far', true), member('f2', 4_000, 'near', true), ...full),
    { join: 'far' }
  );
  assert.equal(choose(member('f1', 13_000, 'far', true)), null);

  assert.equal(choose(neighbor('a', 1_000), neighbor('b', 2_000)), 'found');
  assert.equal(choose(neighbor('a', 1_000), neighbor('b', 13_000)), null);
  // A newcomer and one in its waiting time do not count, and only one of two strong ones does.
  assert.equal(choose(neighbor('a', 1), neighbor('b', 2, { joinedAt: later(-5) })), null);
  assert.equal(choose(neighbor('a', 1), neighbor('b', 2, { allianceLeftAt: later(-5) })), null);
  const strong = { strength: 'strong' as const };
  assert.equal(choose(neighbor('a', 1, strong), neighbor('b', 2, strong)), null);
});
