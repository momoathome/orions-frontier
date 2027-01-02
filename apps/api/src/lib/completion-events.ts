import {
  entriesOf,
  type AchievementKey,
  type BombTarget,
  type LostLevels,
  type QueuedJobKind,
  type ResourceMap,
} from '@orions-frontier/shared';

interface CompletionEventBase {
  eventId: string;
  occurredAt: Date;
  userId: string;
  /** Null for account-wide events such as research. */
  stationId: string | null;
}

export interface MiningDeliveryCompletedEvent extends CompletionEventBase {
  type: 'mining_delivery_completed';
  tripId: string;
  asteroidId: string | null;
  requested: ResourceMap;
  credited: ResourceMap;
  discarded: ResourceMap;
  targetVisibilityVerified: boolean;
  asteroidExhausted: boolean;
  /** The last miners of this assignment came home for good. */
  assignmentEnded: boolean;
  /** Name of the wreck or debris field the cargo is from; null for an asteroid. */
  wreckName: string | null;
}

/** A miner cycle flew at normal speed: the station lacked the Hydrogenium to warp. */
export interface WarpSkippedEvent extends CompletionEventBase {
  type: 'warp_skipped';
  spacecraftKey: string;
  amount: number;
}

/** Smart Miners came home: every vein left on the asteroid is full at the station. */
export interface StorageFullEvent extends CompletionEventBase {
  type: 'storage_full';
  asteroidId: string;
  spacecraftKey: string;
  amount: number;
}

/** Freighters reached one of the owner's stations; what did not fit flies back home. */
export interface TransportDeliveredEvent extends CompletionEventBase {
  type: 'transport_delivered';
  tripId: string;
  fromStationId: string;
  spacecraftKey: string;
  amount: number;
  delivered: ResourceMap;
  returned: ResourceMap;
}

/** Idle miners sent to a new asteroid by Autonomous Rerouting or the Autonomous Mining Fleet. */
export interface MinersAssignedEvent extends CompletionEventBase {
  type: 'miners_assigned';
  assignmentId: string;
  asteroidId: string;
  asteroidName: string;
  spacecraftKey: string;
  amount: number;
  resourceKey: string;
  rerouted: boolean;
}

export interface BuildingCompletedEvent extends CompletionEventBase {
  type: 'building_completed';
  buildingKey: string;
  newLevel: number;
  /** The station had this level before bombers took it. */
  repaired: boolean;
}

export interface DefenseCompletedEvent extends CompletionEventBase {
  type: 'defense_completed';
  defenseKey: string;
  newLevel: number;
  /** The station had this level before bombers took it. */
  repaired: boolean;
  /** Every defense of the station is at its highest level now. */
  allDefensesMaxed: boolean;
}

export interface SpacecraftCompletedEvent extends CompletionEventBase {
  type: 'spacecraft_completed';
  orderId: string;
  spacecraftKey: string;
  amount: number;
}

export interface ResearchCompletedEvent extends CompletionEventBase {
  type: 'research_completed';
  researchId: string;
  technologyKey: string;
  newLevel: number;
}

/** A queued job that could not start was removed and refunded to the station that paid. */
export interface QueueJobDroppedEvent extends CompletionEventBase {
  type: 'queue_job_dropped';
  jobId: string;
  kind: QueuedJobKind;
  key: string;
  targetLevel: number;
  refunded: ResourceMap;
}

export interface WorldMissionCompletedEvent extends CompletionEventBase {
  type: 'world_mission_completed';
  missionId: string;
  missionType: string;
  stage: 'target_reached' | 'arrived';
}

export interface ColonyEstablishedEvent extends CompletionEventBase {
  type: 'colony_established';
  missionId: string;
  colonyStationId: string;
  sectorX: number;
  sectorY: number;
}

export interface CombatResolvedEvent extends CompletionEventBase {
  type: 'combat_resolved';
  missionId: string;
  defenderStationId: string;
  /** Owner of the defending station, so the logbook can tell them without a lookup. */
  defenderUserId?: string;
  winner: string;
  attackerAmount: number;
  attackerLosses: number;
  defenderLosses: number;
  integrityDamage: number;
  defenderIntegrity: number | null;
  /** The defender had attacked this attacker within the last day. */
  payback: boolean;
  stationDestroyed: boolean;
  /** What the bombers aimed at; null for a fleet without bombers. */
  bombTarget: BombTarget | null;
  /** Null if no bomber came through. Exact levels and the leftover are for the defender only. */
  levelsLost: LostLevels | null;
  /** Bombers that Point Defense took after the won battle; part of the attacker's losses. */
  bombersShotDown: number;
  leftoverDamage: number;
  targetVisibilityVerified: boolean;
}

export interface LootAcquiredEvent extends CompletionEventBase {
  type: 'loot_acquired';
  missionId: string;
  resources: ResourceMap;
}

export interface LootDeliveredEvent extends CompletionEventBase {
  type: 'loot_delivered';
  missionId: string;
  requested: ResourceMap;
  credited: ResourceMap;
  discarded: ResourceMap;
}

export interface FleetLossesEvent extends CompletionEventBase {
  type: 'fleet_losses';
  missionId: string;
  attackerLosses: number;
  defenderLosses: number;
}

export interface DebrisCreatedEvent extends CompletionEventBase {
  type: 'debris_created';
  missionId: string;
  debrisId: string;
  resources: ResourceMap;
}

export interface OnboardingChapterCompletedEvent extends CompletionEventBase {
  type: 'onboarding_chapter_completed';
  chapter: number;
}

/** An account reached a tier; recorded with the work that reached it. */
export interface AchievementUnlockedEvent extends CompletionEventBase {
  type: 'achievement_unlocked';
  achievementKey: AchievementKey;
  tier: number;
}

export type PlaytestCompletionEvent =
  | AchievementUnlockedEvent
  | MiningDeliveryCompletedEvent
  | MinersAssignedEvent
  | BuildingCompletedEvent
  | DefenseCompletedEvent
  | SpacecraftCompletedEvent
  | ResearchCompletedEvent
  | QueueJobDroppedEvent
  | WorldMissionCompletedEvent
  | ColonyEstablishedEvent
  | CombatResolvedEvent
  | LootAcquiredEvent
  | LootDeliveredEvent
  | FleetLossesEvent
  | DebrisCreatedEvent
  | WarpSkippedEvent
  | StorageFullEvent
  | TransportDeliveredEvent
  | OnboardingChapterCompletedEvent;

/** The logbook event for a queued job a queue dropped at `at`. */
export const queueJobDropped = (
  job: {
    id: string;
    userId: string;
    stationId: string;
    kind: QueuedJobKind;
    key: string;
    targetLevel: number;
  },
  at: Date,
  refunded: ResourceMap
): QueueJobDroppedEvent => ({
  type: 'queue_job_dropped',
  eventId: completionEventId('queue_job_dropped', job.id),
  occurredAt: at,
  userId: job.userId,
  stationId: job.stationId,
  jobId: job.id,
  kind: job.kind,
  key: job.key,
  targetLevel: job.targetLevel,
  refunded,
});

export function completionEventId(
  kind: PlaytestCompletionEvent['type'],
  sourceId: string,
  stage = 'complete'
): string {
  return `${kind}:${sourceId}:${stage}`;
}

export function discardedResources(requested: ResourceMap, credited: ResourceMap): ResourceMap {
  const discarded: ResourceMap = {};
  for (const [key, requestedAmount] of entriesOf(requested)) {
    const amount = Math.max(0, requestedAmount - (credited[key] ?? 0));
    if (amount > 0) discarded[key] = amount;
  }
  return discarded;
}
