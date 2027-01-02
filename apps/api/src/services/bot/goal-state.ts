import type {
  AsteroidKind,
  AsteroidSize,
  BuildingKey,
  DefenseUpgradeKey,
  OnboardingMissionKey,
  ResearchKey,
  ResearchLevels,
  ResourceMap,
  VisibleStation,
} from '@orions-frontier/shared';
import type { CombatReport } from '@orions-frontier/shared';
import type { BotIntent } from './intent.js';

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
  /** `peakLevel`: the highest ever; levels up to it are repairs at half the price. */
  buildings: {
    buildingKey: BuildingKey;
    level: number;
    peakLevel: number;
    upgradeEndsAt: Date | null;
  }[];
  defense: {
    upgradeKey: DefenseUpgradeKey;
    level: number;
    peakLevel: number;
    upgradeEndsAt: Date | null;
  }[];
  /** Ships grounded by a damaged Dock or Hangar count as locked: no start would be accepted. */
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

/** Account-wide snapshot built from publicly visible data only. */
export interface GoalBotState {
  userId: string;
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
  visibleDebris: {
    id: string;
    x: number;
    y: number;
    resources: ResourceMap;
  }[];
  combatReports: CombatReport[];
  /** Owners the bot learned are protected; raid and retaliation skip them for a while. */
  blockedRaidOwners?: ReadonlySet<string>;
  /** The current beginner mission, set by the tick after its claim; bots work toward it first. */
  onboarding?: { key: OnboardingMissionKey; done: boolean } | null;
  /** Authoritative diagnostic inputs which never participate in candidate selection. */
  conflictDiagnostics: {
    protectedOwnerIds: string[];
  };
}

export type GoalResult =
  | { type: 'success'; intent: BotIntent; reason: string }
  | { type: 'waiting' | 'saving' | 'blocked'; reason: string }
  | { type: 'complete'; goalType: string; targetRef: string; reason: string };
