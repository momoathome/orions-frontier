import type {
  AsteroidKind,
  AsteroidSize,
  BuildingKey,
  DefenseUpgradeKey,
  OnboardingMissionKey,
  ResearchKey,
  ResearchLevels,
  ResourceKey,
  ResourceMap,
  VisibleStation,
} from '@orions-frontier/shared';
import type { AttackForecast, CombatReport } from '@orions-frontier/shared';
import type { BotIntent } from './intent.js';
import type { BotStrength } from './profiles.js';

export interface ResourceCost {
  resourceKey: ResourceKey;
  amount: number;
}

/** Per-station snapshot for the goal-driven bot strategy. */
export interface StationSnapshot {
  id: string;
  name: string;
  x: number;
  y: number;
  sectorId: string;
  sectorX: number;
  sectorY: number;
  createdAt: Date;
  storageCapacity: number;
  resources: ResourceMap;
  buildings: { buildingKey: BuildingKey; level: number; upgradeEndsAt: Date | null }[];
  defense: { upgradeKey: DefenseUpgradeKey; level: number; upgradeEndsAt: Date | null }[];
  fleets: { spacecraftKey: string; amount: number; lockedAmount: number }[];
  builds: { spacecraftKey: string; amount: number }[];
  /** Account-wide research levels, copied onto every station for the station-level helpers. */
  research: ResearchLevels;
  miningAssignments: {
    id: string;
    asteroidId: string;
    spacecraftKey: string;
    assignedAmount: number;
    recallRequestedAmount: number;
    status: string;
  }[];
  trips: {
    id: string;
    purpose: string;
    status: string;
    arrivesAt: Date;
    toId: string;
  }[];
  /** Moving world missions only (traveling or returning). */
  missions: {
    missionType: string;
    status: string;
    arrivesAt: Date;
    targetSectorX: number;
    targetSectorY: number;
  }[];
  /** Unresolved attacks only. */
  combatMissions: {
    id: string;
    defenderStationId: string;
    status: string;
    createdAt: Date;
  }[];
}

/** One attack the bot could launch now, with the forecast a player would see for it. */
export interface RaidPlan {
  sourceId: string;
  fleet: Record<string, number>;
  attack: number;
  winChance: AttackForecast['winChance'];
  /** Weighted lower end of the loot forecast, less what the expected losses cannot carry. */
  lootValue: number;
  /** Weighted cost of the ships that fly. */
  fleetValue: number;
  /** Weighted cost of the ships the win is expected to take. */
  lossValue: number;
}

/** Account-wide snapshot built from publicly visible data only. */
export interface GoalBotState {
  userId: string;
  strength: BotStrength;
  now: Date;
  completedExpeditions: number;
  /** When the drone price is back at its base; null if it is. */
  dronePriceBaseAt: Date | null;
  research: { levels: ResearchLevels; active: ResearchKey[]; slots: number };
  ownStations: StationSnapshot[];
  visibleAsteroids: {
    id: string;
    x: number;
    y: number;
    size: AsteroidSize;
    kind: AsteroidKind;
    remainingByResource: ResourceMap;
    remainingAmount: number;
  }[];
  visibleStations: VisibleStation[];
  /** Influence of the bot and the owners of the visible stations, as the public ranking shows it. */
  influence: ReadonlyMap<string, number>;
  /** The bot's previous decision, maybe hours ago; what happened since is news to it. */
  lastLookAt?: Date;
  visibleDebris: {
    id: string;
    x: number;
    y: number;
    resources: ResourceMap;
  }[];
  combatReports: CombatReport[];
  /** Owners the bot learned are protected; raid and retaliation skip them for a while. */
  blockedRaidOwners?: ReadonlySet<string>;
  /** Forecast attacks by target station, loaded before the goals are scored. */
  raidPlans?: ReadonlyMap<string, RaidPlan>;
  /** The current beginner mission, set by the tick after its claim; bots work toward it first. */
  onboarding?: { key: OnboardingMissionKey; done: boolean } | null;
  /** Authoritative diagnostic inputs which never participate in candidate selection. */
  conflictDiagnostics: {
    protectedOwnerIds: string[];
  };
}

export type GoalResult =
  | { type: 'success'; intent: BotIntent; reason: string }
  | { type: 'waiting' | 'blocked'; reason: string }
  /** `costs` is what the goal saves for; a side step leaves it untouched. */
  | { type: 'saving'; reason: string; costs: readonly ResourceCost[] }
  | { type: 'complete'; goalType: string; targetRef: string; reason: string };
