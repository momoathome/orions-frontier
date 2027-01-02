import { entriesOf, resourceKeys, type ResourceMap } from '@orions-frontier/shared';
import {
  BOT_RESOURCE_PREFERENCE_WEIGHTS,
  type BotDecisionOutcome,
} from '../../services/bot/index.js';
import type { WorldTickResult } from '../../services/simulation/index.js';
import type { PlaytestCompletionEvent } from '../../lib/completion-events.js';
import type { PlaytestAliasRegistry } from './aliases.js';
import {
  addDecisionQuality,
  DecisionQualityTracker,
  emptyDecisionQuality,
} from './decision-quality.js';
import { milestoneKeys, recordMilestone } from './milestones.js';
import {
  addResources,
  emptyConflictMetrics,
  emptyDevelopmentMetrics,
  emptyEconomyMetrics,
  emptyExpansionMetrics,
  emptyGoalMetrics,
  emptySalvageMetrics,
  safeRatio,
  snapshotWorld,
  type AggregateMetrics,
  type BotMetrics,
  type GoalMetrics,
  type PlaytestMetrics,
  type ProfileMetrics,
} from './metrics.js';
import type { PlaytestPopulationMember } from './population.js';
import type {
  PlaytestBotSnapshot,
  PlaytestStateSnapshot,
  PlaytestStationSnapshot,
} from './snapshot-loader.js';

/** Goal timing of one station's decision stream; each station of a bot has a goal of its own. */
interface GoalTracking {
  currentGoal: string | null;
  bindingStartedAt: number | null;
  lastDecisionAt: number | null;
}

interface BotAggregationState {
  metrics: BotMetrics;
  quality: DecisionQualityTracker;
  goalSlots: Map<string, GoalTracking>;
  colonyFoundedAt: Map<string, number>;
  colonyStableAt: Map<string, number>;
}

interface StationSampleState {
  ownerAlias: string;
  capturedAt: number;
  wasFull: boolean;
}

function createBot(
  botAlias: string,
  profile: string,
  populationKind: string,
  joinedAt: string
): BotAggregationState {
  return {
    metrics: {
      botAlias,
      profile,
      populationKind,
      joinedAt,
      eliminatedAt: null,
      goals: {},
      milestones: {},
      economy: emptyEconomyMetrics(),
      development: emptyDevelopmentMetrics(),
      expansion: emptyExpansionMetrics(),
      conflict: emptyConflictMetrics(),
      salvage: emptySalvageMetrics(),
      decisionQuality: emptyDecisionQuality(),
    },
    quality: new DecisionQualityTracker(),
    goalSlots: new Map(),
    colonyFoundedAt: new Map(),
    colonyStableAt: new Map(),
  };
}

function recordColonyStabilization(
  state: BotAggregationState,
  stationAlias: string,
  observedStableAt: number
): void {
  const stableAt = Math.min(
    state.colonyStableAt.get(stationAlias) ?? observedStableAt,
    observedStableAt
  );
  state.colonyStableAt.set(stationAlias, stableAt);

  const foundedAt = state.colonyFoundedAt.get(stationAlias);
  if (foundedAt === undefined) return;

  const duration = Math.max(0, stableAt - foundedAt);
  const expansion = state.metrics.expansion;
  expansion.colonyStabilizationDurationMs =
    expansion.colonyStabilizationDurationMs === null
      ? duration
      : Math.min(expansion.colonyStabilizationDurationMs, duration);
  const colonyMetrics = expansion.coloniesByStation[stationAlias];
  if (colonyMetrics?.stabilizationDurationMs === null) {
    colonyMetrics.stabilizationDurationMs = duration;
  }
  recordMilestone(state.metrics.milestones, 'stableColony', new Date(stableAt));
}

function goal(metrics: BotMetrics, goalType: string): GoalMetrics {
  return (metrics.goals[goalType] ??= emptyGoalMetrics());
}

function weighted(resources: ResourceMap): number {
  return entriesOf(resources).reduce(
    (sum, [resourceKey, amount]) => sum + amount * BOT_RESOURCE_PREFERENCE_WEIGHTS[resourceKey],
    0
  );
}

function sumRecord(target: Record<string, number>, source: Record<string, number>): void {
  for (const [key, value] of Object.entries(source)) {
    target[key] = (target[key] ?? 0) + value;
  }
}

function emptyAggregate(): AggregateMetrics {
  return {
    bots: 0,
    goals: {},
    milestonesReached: {},
    economy: emptyEconomyMetrics(),
    development: emptyDevelopmentMetrics(),
    expansion: emptyExpansionMetrics(),
    conflict: emptyConflictMetrics(),
    salvage: emptySalvageMetrics(),
    decisionQuality: emptyDecisionQuality(),
  };
}

function addGoal(target: GoalMetrics, source: GoalMetrics): void {
  target.selections += source.selections;
  target.activeDurationMs += source.activeDurationMs;
  target.switches += source.switches;
  target.completions += source.completions;
  target.success += source.success;
  target.failed += source.failed;
  target.waiting += source.waiting;
  target.saving += source.saving;
  target.blocked += source.blocked;
  target.maximumBindingDurationMs = Math.max(
    target.maximumBindingDurationMs,
    source.maximumBindingDurationMs
  );
}

function aggregateBots(bots: readonly BotMetrics[]): AggregateMetrics {
  const aggregate = emptyAggregate();
  aggregate.bots = bots.length;
  for (const bot of bots) {
    for (const [goalType, source] of Object.entries(bot.goals)) {
      addGoal((aggregate.goals[goalType] ??= emptyGoalMetrics()), source);
    }
    for (const milestone of milestoneKeys) {
      if (bot.milestones[milestone]) {
        aggregate.milestonesReached[milestone] = (aggregate.milestonesReached[milestone] ?? 0) + 1;
      }
    }
    addResources(aggregate.economy.minedResources, bot.economy.minedResources);
    addResources(aggregate.economy.deliveredResources, bot.economy.deliveredResources);
    addResources(aggregate.economy.discardedResources, bot.economy.discardedResources);
    aggregate.economy.weightedDeliveredUnits += bot.economy.weightedDeliveredUnits;
    for (const resourceKey of resourceKeys) {
      // A bot without a station snapshot has no minimum; it must not pull the aggregate to 0.
      const current = bot.economy.minimumResources[resourceKey];
      if (current === undefined) continue;
      const known = aggregate.economy.minimumResources[resourceKey];
      aggregate.economy.minimumResources[resourceKey] =
        known === undefined ? current : Math.min(known, current);
    }
    aggregate.economy.fullStorageDurationMs += bot.economy.fullStorageDurationMs;
    sumRecord(
      aggregate.economy.fullStorageDurationByStationMs,
      bot.economy.fullStorageDurationByStationMs
    );
    aggregate.economy.exhaustedAsteroids += bot.economy.exhaustedAsteroids;
    aggregate.economy.unreachableResourceNeeds += bot.economy.unreachableResourceNeeds;

    aggregate.development.buildingLevelTotal += bot.development.buildingLevelTotal;
    aggregate.development.defenseLevelTotal += bot.development.defenseLevelTotal;
    aggregate.development.completedResearch += bot.development.completedResearch;
    aggregate.development.influence += bot.development.influence;
    aggregate.development.spacecraftUnits += bot.development.spacecraftUnits;
    sumRecord(aggregate.development.spacecraftBuilt, bot.development.spacecraftBuilt);
    aggregate.development.shipyardActiveSamples += bot.development.shipyardActiveSamples;
    aggregate.development.snapshotSamples += bot.development.snapshotSamples;

    aggregate.expansion.expeditions += bot.expansion.expeditions;
    aggregate.expansion.colonies += bot.expansion.colonies;
    aggregate.expansion.stations += bot.expansion.stations;
    Object.assign(
      aggregate.expansion.coloniesByStation,
      structuredClone(bot.expansion.coloniesByStation)
    );
    if (bot.expansion.colonyStabilizationDurationMs !== null) {
      aggregate.expansion.colonyStabilizationDurationMs =
        aggregate.expansion.colonyStabilizationDurationMs === null
          ? bot.expansion.colonyStabilizationDurationMs
          : Math.min(
              aggregate.expansion.colonyStabilizationDurationMs,
              bot.expansion.colonyStabilizationDurationMs
            );
    }

    aggregate.conflict.attacks += bot.conflict.attacks;
    aggregate.conflict.retaliations += bot.conflict.retaliations;
    aggregate.conflict.protectionRejections += bot.conflict.protectionRejections;
    aggregate.conflict.wins += bot.conflict.wins;
    aggregate.conflict.losses += bot.conflict.losses;
    aggregate.conflict.attackerLosses += bot.conflict.attackerLosses;
    aggregate.conflict.defenderLosses += bot.conflict.defenderLosses;
    addResources(aggregate.conflict.loot, bot.conflict.loot);
    sumRecord(aggregate.conflict.targets, bot.conflict.targets);
    aggregate.conflict.maximumObservedReserve = Math.max(
      aggregate.conflict.maximumObservedReserve,
      bot.conflict.maximumObservedReserve
    );
    aggregate.conflict.opportunitySamples += bot.conflict.opportunitySamples;
    aggregate.conflict.visibleTargets += bot.conflict.visibleTargets;
    aggregate.conflict.eligibleAfterProtectionAndCooldown +=
      bot.conflict.eligibleAfterProtectionAndCooldown;
    aggregate.conflict.sufficientFleetAndReserve += bot.conflict.sufficientFleetAndReserve;
    aggregate.conflict.viableTargets += bot.conflict.viableTargets;
    sumRecord(aggregate.conflict.opportunityStages, bot.conflict.opportunityStages);

    addResources(aggregate.salvage.debrisCreatedResources, bot.salvage.debrisCreatedResources);
    addResources(aggregate.salvage.salvagedResources, bot.salvage.salvagedResources);
    aggregate.salvage.missions += bot.salvage.missions;
    aggregate.salvage.collectorBuilds += bot.salvage.collectorBuilds;

    addDecisionQuality(aggregate.decisionQuality, bot.decisionQuality);
  }
  aggregate.development.shipyardUtilization = safeRatio(
    aggregate.development.shipyardActiveSamples,
    aggregate.development.snapshotSamples
  );
  return aggregate;
}

function normalizeAggregate(aggregate: AggregateMetrics): AggregateMetrics {
  for (const goalMetrics of Object.values(aggregate.goals)) {
    for (const [key, value] of entriesOf(goalMetrics)) {
      if (!Number.isFinite(value)) goalMetrics[key] = 0;
    }
  }
  return aggregate;
}

function applyBotSnapshot(
  state: BotAggregationState,
  botSnapshot: PlaytestBotSnapshot,
  ownedStations: readonly PlaytestStationSnapshot[],
  capturedAt: string
): void {
  const { metrics } = state;
  metrics.eliminatedAt = null;
  metrics.profile = botSnapshot.profile;
  metrics.populationKind = botSnapshot.populationKind;
  metrics.development.buildingLevelTotal = ownedStations.reduce(
    (sum, station) => sum + station.buildingLevelTotal,
    0
  );
  metrics.development.defenseLevelTotal = ownedStations.reduce(
    (sum, station) => sum + station.defenseLevelTotal,
    0
  );
  metrics.development.completedResearch = botSnapshot.completedResearch;
  metrics.development.influence = botSnapshot.influence;
  metrics.development.spacecraftUnits = botSnapshot.spacecraftUnits;
  metrics.development.snapshotSamples += 1;
  if (ownedStations.some((station) => station.activeBuildOrders > 0)) {
    metrics.development.shipyardActiveSamples += 1;
  }
  metrics.development.shipyardUtilization = safeRatio(
    metrics.development.shipyardActiveSamples,
    metrics.development.snapshotSamples
  );
  metrics.expansion.stations = botSnapshot.stationCount;
  metrics.conflict.maximumObservedReserve = Math.max(
    metrics.conflict.maximumObservedReserve,
    botSnapshot.spacecraftUnits - botSnapshot.lockedSpacecraftUnits
  );
  if (
    ownedStations.some(
      (station) =>
        station.stationAlias.endsWith('/station-001') &&
        station.resourceUnits > 0 &&
        station.spacecraftUnits > 0
    )
  ) {
    recordMilestone(metrics.milestones, 'stableInitialStation', capturedAt);
  }
  const spacecraftByKey: Record<string, number> = {};
  for (const station of ownedStations) {
    sumRecord(spacecraftByKey, station.spacecraftByKey);
  }
  if ((spacecraftByKey['mole'] ?? 0) >= 3 && (spacecraftByKey['titan'] ?? 0) >= 1) {
    recordMilestone(metrics.milestones, 'threeMolesAndTitan', capturedAt);
  }
}

/** Clears what only stations provide; research and event totals stay. */
function eliminateBot(state: BotAggregationState, capturedAt: string): void {
  const { metrics } = state;
  metrics.eliminatedAt ??= capturedAt;
  metrics.development.buildingLevelTotal = 0;
  metrics.development.defenseLevelTotal = 0;
  metrics.development.spacecraftUnits = 0;
  // known-limit: influence also drops its research share; recompute from research if reports need it.
  metrics.development.influence = 0;
  metrics.expansion.stations = 0;
}

export class PlaytestAggregator {
  private readonly bots = new Map<string, BotAggregationState>();
  private readonly stationSamples = new Map<string, StationSampleState>();
  private readonly exhaustedAsteroids = new Set<string>();
  // known-limit: debris left before the run counts as mining; lift it with a kind on the event.
  private readonly debrisIds = new Set<string>();
  private latestSnapshot: PlaytestStateSnapshot | null = null;
  private finalizedAt: number | null = null;

  constructor(private readonly aliases: PlaytestAliasRegistry) {}

  registerPopulationMember(member: PlaytestPopulationMember): void {
    const existing = this.bots.get(member.alias);
    if (existing) return;
    this.bots.set(
      member.alias,
      createBot(member.alias, member.profile, member.populationKind, member.joinedAt.toISOString())
    );
  }

  private bot(userId: string, profile = 'unknown', at = new Date()): BotAggregationState {
    const alias = this.aliases.user(userId);
    let state = this.bots.get(alias);
    if (!state) {
      state = createBot(alias, profile, 'unknown', at.toISOString());
      this.bots.set(alias, state);
    } else if (state.metrics.profile === 'unknown' && profile !== 'unknown') {
      state.metrics.profile = profile;
    }
    return state;
  }

  consumeDecision(decision: BotDecisionOutcome): void {
    const state = this.bot(decision.botUserId, decision.profile, decision.decidedAt);
    state.quality.consumeDecision(decision);
    const now = decision.decidedAt.getTime();
    const slotKey = decision.goalStationId ?? '';
    const slot = state.goalSlots.get(slotKey) ?? {
      currentGoal: null,
      bindingStartedAt: null,
      lastDecisionAt: null,
    };
    state.goalSlots.set(slotKey, slot);
    if (decision.onboardingChapterCompleted === 1) {
      recordMilestone(state.metrics.milestones, 'onboardingChapter1', decision.decidedAt);
    }
    if (slot.currentGoal && slot.lastDecisionAt !== null) {
      goal(state.metrics, slot.currentGoal).activeDurationMs += Math.max(
        0,
        now - slot.lastDecisionAt
      );
    }

    const before = decision.activeGoalBefore;
    const after = decision.activeGoalAfter;
    const completedGoalType =
      decision.completedGoalType ??
      (before && !after && decision.resultKind === 'complete' ? before : null);
    if (completedGoalType) {
      goal(state.metrics, completedGoalType).completions += 1;
    }
    if (after && after !== before) {
      const selected = goal(state.metrics, after);
      selected.selections += 1;
      if (before && completedGoalType !== before) selected.switches += 1;
      if (slot.bindingStartedAt !== null && slot.currentGoal) {
        const duration = Math.max(0, now - slot.bindingStartedAt);
        const previous = goal(state.metrics, slot.currentGoal);
        previous.maximumBindingDurationMs = Math.max(previous.maximumBindingDurationMs, duration);
      }
      slot.bindingStartedAt = now;
    } else if (after && slot.bindingStartedAt === null) {
      slot.bindingStartedAt = now;
    }
    const attributedGoal = after ?? before ?? 'none';
    const result = goal(state.metrics, attributedGoal);
    if (decision.resultKind === 'success') result.success += 1;
    else if (decision.resultKind === 'failed') result.failed += 1;
    else if (decision.resultKind === 'waiting') result.waiting += 1;
    else if (decision.resultKind === 'saving') result.saving += 1;
    else if (decision.resultKind === 'blocked') result.blocked += 1;
    if (before && !after && slot.bindingStartedAt !== null) {
      result.maximumBindingDurationMs = Math.max(
        result.maximumBindingDurationMs,
        now - slot.bindingStartedAt
      );
      slot.bindingStartedAt = null;
    }
    if (
      (decision.resultKind === 'blocked' || decision.resultKind === 'saving') &&
      /not reachable/i.test(decision.normalizedReason)
    ) {
      state.metrics.economy.unreachableResourceNeeds += 1;
    }
    if (/protected from attacks/i.test(decision.normalizedReason)) {
      state.metrics.conflict.protectionRejections += 1;
    }
    if (decision.conflictOpportunity) {
      const opportunity = decision.conflictOpportunity;
      state.metrics.conflict.opportunitySamples += 1;
      state.metrics.conflict.visibleTargets += opportunity.visibleTargets;
      state.metrics.conflict.eligibleAfterProtectionAndCooldown +=
        opportunity.eligibleAfterProtectionAndCooldown;
      state.metrics.conflict.sufficientFleetAndReserve += opportunity.sufficientFleetAndReserve;
      state.metrics.conflict.viableTargets += opportunity.viableTargets;
      state.metrics.conflict.opportunityStages[opportunity.lastExclusionStage] =
        (state.metrics.conflict.opportunityStages[opportunity.lastExclusionStage] ?? 0) + 1;
    }
    if (
      decision.resultKind === 'success' &&
      decision.action === 'start_attack' &&
      (before === 'retaliate' || after === 'retaliate')
    ) {
      state.metrics.conflict.retaliations += 1;
      recordMilestone(state.metrics.milestones, 'firstRetaliation', decision.decidedAt);
    }
    slot.currentGoal = after;
    slot.lastDecisionAt = now;
  }

  consumeCompletion(event: PlaytestCompletionEvent): void {
    const state = this.bot(event.userId, 'unknown', event.occurredAt);
    const metrics = state.metrics;
    switch (event.type) {
      case 'mining_delivery_completed': {
        addResources(metrics.economy.minedResources, event.requested);
        addResources(metrics.economy.deliveredResources, event.credited);
        addResources(metrics.economy.discardedResources, event.discarded);
        metrics.economy.weightedDeliveredUnits += weighted(event.credited);
        recordMilestone(metrics.milestones, 'firstMining', event.occurredAt);
        // Salvagers deliver on the mining path; their debris came from a battle this run.
        if (event.asteroidId && this.debrisIds.has(event.asteroidId)) {
          metrics.salvage.missions += 1;
          addResources(metrics.salvage.salvagedResources, event.credited);
          recordMilestone(metrics.milestones, 'firstSalvage', event.occurredAt);
        }
        if (event.asteroidExhausted && event.asteroidId) {
          const alias = this.aliases.entity('asteroid', event.asteroidId);
          if (!this.exhaustedAsteroids.has(alias)) {
            this.exhaustedAsteroids.add(alias);
            metrics.economy.exhaustedAsteroids += 1;
          }
        }
        break;
      }
      case 'spacecraft_completed':
        metrics.development.spacecraftBuilt[event.spacecraftKey] =
          (metrics.development.spacecraftBuilt[event.spacecraftKey] ?? 0) + event.amount;
        if (event.spacecraftKey === 'collector') metrics.salvage.collectorBuilds += event.amount;
        break;
      case 'research_completed':
        recordMilestone(metrics.milestones, 'firstResearch', event.occurredAt);
        // Spectral is the bridge to Kyber and the midgame.
        if (event.technologyKey === 'spectral_analysis') {
          recordMilestone(metrics.milestones, 'spectralAnalysis', event.occurredAt);
        }
        break;
      case 'defense_completed':
        recordMilestone(metrics.milestones, 'firstDefense', event.occurredAt);
        break;
      case 'world_mission_completed':
        if (event.missionType === 'expedition' && event.stage === 'target_reached') {
          metrics.expansion.expeditions += 1;
          recordMilestone(metrics.milestones, 'firstExpedition', event.occurredAt);
        }
        break;
      case 'colony_established': {
        metrics.expansion.colonies += 1;
        const colonyAlias = this.aliases.registerStation(event.userId, event.colonyStationId);
        state.colonyFoundedAt.set(colonyAlias, event.occurredAt.getTime());
        metrics.expansion.coloniesByStation[colonyAlias] = {
          foundedAt: event.occurredAt.toISOString(),
          stabilizationDurationMs: null,
        };
        recordMilestone(metrics.milestones, 'firstColony', event.occurredAt);
        const stableAt = state.colonyStableAt.get(colonyAlias);
        if (stableAt !== undefined) {
          recordColonyStabilization(state, colonyAlias, stableAt);
        }
        break;
      }
      case 'combat_resolved':
        metrics.conflict.attacks += 1;
        if (event.winner === 'attacker') metrics.conflict.wins += 1;
        else metrics.conflict.losses += 1;
        {
          const target = this.aliases.station(event.defenderStationId);
          metrics.conflict.targets[target] = (metrics.conflict.targets[target] ?? 0) + 1;
        }
        recordMilestone(metrics.milestones, 'firstAttack', event.occurredAt);
        break;
      case 'fleet_losses':
        metrics.conflict.attackerLosses += event.attackerLosses;
        metrics.conflict.defenderLosses += event.defenderLosses;
        break;
      case 'loot_acquired':
        addResources(metrics.conflict.loot, event.resources);
        break;
      case 'debris_created':
        addResources(metrics.salvage.debrisCreatedResources, event.resources);
        this.debrisIds.add(event.debrisId);
        break;
      default:
        break;
    }
  }

  consumeWorldTick(tick: WorldTickResult): void {
    if (this.finalizedAt !== null) throw new Error('Cannot aggregate after finalization');
    for (const event of tick.events) this.consumeCompletion(event);
    for (const decision of tick.botDecisions) this.consumeDecision(decision);
  }

  consumeSnapshot(snapshot: PlaytestStateSnapshot): void {
    if (this.finalizedAt !== null) throw new Error('Cannot aggregate after finalization');
    const capturedAt = new Date(snapshot.capturedAt).getTime();
    this.latestSnapshot = structuredClone(snapshot);
    for (const botSnapshot of snapshot.bots) {
      const state =
        this.bots.get(botSnapshot.botAlias) ??
        createBot(
          botSnapshot.botAlias,
          botSnapshot.profile,
          botSnapshot.populationKind,
          snapshot.capturedAt
        );
      this.bots.set(botSnapshot.botAlias, state);
      const ownedStations = snapshot.stations.filter(
        (station) => station.ownerAlias === botSnapshot.botAlias
      );
      applyBotSnapshot(state, botSnapshot, ownedStations, snapshot.capturedAt);
      for (const station of ownedStations) this.sampleStation(state, station, capturedAt);
    }
    const present = new Set(snapshot.bots.map((bot) => bot.botAlias));
    for (const state of this.bots.values()) {
      // Snapshots list bots by their stations, so a bot that lost its last one disappears.
      if (state.metrics.development.snapshotSamples > 0 && !present.has(state.metrics.botAlias)) {
        eliminateBot(state, snapshot.capturedAt);
      }
    }
  }

  private sampleStation(
    state: BotAggregationState,
    station: PlaytestStationSnapshot,
    capturedAt: number
  ): void {
    for (const resourceKey of resourceKeys) {
      const amount = station.resources[resourceKey] ?? 0;
      const current = state.metrics.economy.minimumResources[resourceKey];
      state.metrics.economy.minimumResources[resourceKey] =
        current === undefined ? amount : Math.min(current, amount);
    }
    state.quality.sampleStation(station.stationAlias, station.quality, capturedAt);
    const previous = this.stationSamples.get(station.stationAlias);
    if (previous?.wasFull) {
      const duration = Math.max(0, capturedAt - previous.capturedAt);
      state.metrics.economy.fullStorageDurationMs += duration;
      state.metrics.economy.fullStorageDurationByStationMs[station.stationAlias] =
        (state.metrics.economy.fullStorageDurationByStationMs[station.stationAlias] ?? 0) +
        duration;
    }
    const isFull =
      station.storageCapacityPerResource > 0 &&
      Object.values(station.resources).some(
        (amount) => amount >= station.storageCapacityPerResource
      );
    this.stationSamples.set(station.stationAlias, {
      ownerAlias: station.ownerAlias,
      capturedAt,
      wasFull: isFull,
    });
    if (station.resourceUnits > 0 && station.spacecraftUnits > 0) {
      recordColonyStabilization(state, station.stationAlias, capturedAt);
    }
  }

  finalize(virtualEnd: Date): PlaytestMetrics {
    const end = virtualEnd.getTime();
    if (this.finalizedAt === null) {
      for (const state of this.bots.values()) {
        state.metrics.decisionQuality = state.quality.finalize(
          state.metrics.botAlias,
          this.latestSnapshot?.battles ?? []
        );
        for (const slot of state.goalSlots.values()) {
          if (!slot.currentGoal || slot.lastDecisionAt === null) continue;
          const current = goal(state.metrics, slot.currentGoal);
          current.activeDurationMs += Math.max(0, end - slot.lastDecisionAt);
          if (slot.bindingStartedAt !== null) {
            current.maximumBindingDurationMs = Math.max(
              current.maximumBindingDurationMs,
              end - slot.bindingStartedAt
            );
          }
        }
      }
      this.finalizedAt = end;
    } else if (this.finalizedAt !== end) {
      throw new Error('Playtest metrics were already finalized at a different time');
    }

    const bots = [...this.bots.values()]
      .map((state) => structuredClone(state.metrics))
      .sort((left, right) => left.botAlias.localeCompare(right.botAlias));
    const profileNames = [...new Set(bots.map((bot) => bot.profile))].sort();
    const profiles: ProfileMetrics[] = profileNames.map((profile) => ({
      profile,
      ...normalizeAggregate(aggregateBots(bots.filter((bot) => bot.profile === profile))),
    }));
    const run = normalizeAggregate(aggregateBots(bots));
    const world = snapshotWorld(this.latestSnapshot);
    run.salvage.remainingDebrisResources = { ...world.debrisResources };
    return {
      bots,
      profiles,
      run,
      stations: [...(this.latestSnapshot?.stations ?? [])].sort((left, right) =>
        left.stationAlias.localeCompare(right.stationAlias)
      ),
      world,
      finalSnapshotAt: this.latestSnapshot?.capturedAt ?? null,
    };
  }
}
