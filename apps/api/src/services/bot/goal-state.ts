import type {
  AsteroidKind,
  AsteroidSize,
  BotStrength,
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
    /** Warps every round trip it can pay. */
    warp?: boolean;
  }[];
  trips: {
    id: string;
    assignmentId?: string | null;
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
  /** Hydrogenium to warp both ways; undefined if the fleet flies without. */
  warpFuel?: number | undefined;
}

/** What a bot knows through its alliance, the same as a player would. */
export interface BotAlliance {
  /** The other members. */
  memberIds: ReadonlySet<string>;
  /** Everyone in an alliance at war with this one. */
  enemyIds: ReadonlySet<string>;
  /** Attacks on their way to a member's station. */
  attacks: { stationId: string; name: string; x: number; y: number; arrivesAt: Date }[];
  /** The bot's fleets at a member's station or on their way there. */
  fleets: { id: string; homeStationId: string; hostStationId: string; hostStationName: string }[];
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
  /** Only battles of the bot itself, so an ally's fights raise no fear and call for no revenge. */
  combatReports: CombatReport[];
  /** Undefined without an alliance. */
  alliance?: BotAlliance | undefined;
  /** Owners the bot learned are protected; raid and retaliation skip them for a while. */
  blockedRaidOwners?: ReadonlySet<string>;
  /** Forecast attacks by target station, loaded before the goals are scored. */
  raidPlans?: ReadonlyMap<string, RaidPlan>;
  /** What the goal of each station saves for, by station; warp leaves it alone. */
  savings?: ReadonlyMap<string, readonly ResourceCost[]>;
  /** When the bot leaves again; ships that dock later wait for its next visit. */
  visitEndsAt?: Date;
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
