import {
  calculateCrewCapacity,
  calculateCrewUsage,
  discountedBuildingUpgradeCost,
  getBuilding,
  getSpacecraft,
  researchModifiers,
} from '@orions-frontier/game-config';
import {
  entriesOf,
  type BuildingKey,
  type ResearchLevels,
  type ResourceMap,
} from '@orions-frontier/shared';
import {
  BOT_RESOURCE_PREFERENCE_WEIGHTS,
  type BotDecisionOutcome,
} from '../../services/bot/index.js';

/**
 * How sensibly the bots decide, independent of how fast they grow: idle ships, bottlenecks they
 * could solve, raids that pay and reactions to attacks. See docs/bot-intelligence-plan.md.
 */
export interface DecisionQualityMetrics {
  minerSamples: number;
  idleMinerSamples: number;
  idleMinerShare: number;
  /** Time with a full Hangar or storage while its next level was affordable and not under way. */
  solvableBottleneckMs: number;
  decisions: number;
  savingDecisions: number;
  savingShare: number;
  raids: number;
  profitableRaids: number;
  raidLootValue: number;
  raidLossValue: number;
  raidNetValue: number;
  /** Attacks on an owner this bot had already attacked within the last 24 h. */
  repeatRaids: number;
  attacksReceived: number;
  attackReactions: number;
  attackReactionMs: number;
  averageAttackReactionMs: number | null;
  /** Resources left near the worst supplied own station, as a share of the start. */
  depositsLeftShare: number | null;
}

/** What one station shows about its owner's decisions at a snapshot. */
export interface StationQuality {
  miners: number;
  idleMiners: number;
  solvableBottleneck: boolean;
  nearbyResources: number;
}

/** One resolved attack of a controlled bot, valued with the bots' resource weights. */
export interface PlaytestBattle {
  attackerAlias: string;
  defenderAlias: string;
  resolvedAt: string;
  lootValue: number;
  lossValue: number;
}

export const NEARBY_DEPOSIT_RANGE = 6_000;
const REPEAT_RAID_WINDOW_MS = 24 * 3_600_000;
const DEFENSIVE_GOALS: readonly (string | null)[] = ['fortify_station', 'build_strike_force'];

export const resourceValue = (resources: ResourceMap): number =>
  entriesOf(resources).reduce(
    (sum, [key, amount]) => sum + amount * BOT_RESOURCE_PREFERENCE_WEIGHTS[key],
    0
  );

/** Build cost of the ships that did not come back. */
export function fleetLossValue(
  sent: Record<string, number>,
  survivors: Record<string, number>
): number {
  return Object.entries(sent).reduce((sum, [key, amount]) => {
    const lost = amount - (survivors[key] ?? 0);
    const unit = (getSpacecraft(key)?.costs ?? []).reduce(
      (cost, entry) => cost + entry.amount * BOT_RESOURCE_PREFERENCE_WEIGHTS[entry.resourceKey],
      0
    );
    return sum + lost * unit;
  }, 0);
}

export function stationQuality(station: {
  x: number;
  y: number;
  resources: ResourceMap;
  storageCapacity: number;
  buildings: readonly { buildingKey: string; level: number; upgradeEndsAt: Date | null }[];
  fleets: readonly { spacecraftKey: string; amount: number; lockedAmount: number }[];
  builds: readonly { spacecraftKey: string; amount: number }[];
  research: ResearchLevels;
  deposits: readonly { x: number; y: number; amount: number }[];
}): StationQuality {
  const modifiers = researchModifiers(station.research);
  const miners = station.fleets.filter(
    (fleet) => getSpacecraft(fleet.spacecraftKey)?.role === 'miner'
  );
  const solvable = (key: BuildingKey) => {
    const building = station.buildings.find((entry) => entry.buildingKey === key);
    const level = building?.level ?? 0;
    return (
      !building?.upgradeEndsAt &&
      level < getBuilding(key).maxLevel &&
      discountedBuildingUpgradeCost(key, level + 1, modifiers.buildingCost).every(
        (cost) => (station.resources[cost.resourceKey] ?? 0) >= cost.amount
      )
    );
  };
  const hangarLevel = station.buildings.find((entry) => entry.buildingKey === 'hangar')?.level ?? 0;
  const freeCrew =
    calculateCrewCapacity(hangarLevel, modifiers.crew) -
    calculateCrewUsage(station.fleets) -
    calculateCrewUsage(station.builds);
  const smallestCrew = getSpacecraft('mole')?.crew ?? 0;
  const storageFull = Object.values(station.resources).some(
    (amount) => amount >= station.storageCapacity
  );
  return {
    miners: miners.reduce((sum, fleet) => sum + fleet.amount, 0),
    idleMiners: miners.reduce((sum, fleet) => sum + fleet.amount - fleet.lockedAmount, 0),
    solvableBottleneck:
      (freeCrew < smallestCrew && solvable('hangar')) || (storageFull && solvable('warehouse')),
    nearbyResources: station.deposits.reduce(
      (sum, deposit) =>
        Math.hypot(deposit.x - station.x, deposit.y - station.y) <= NEARBY_DEPOSIT_RANGE
          ? sum + deposit.amount
          : sum,
      0
    ),
  };
}

export function emptyDecisionQuality(): DecisionQualityMetrics {
  return {
    minerSamples: 0,
    idleMinerSamples: 0,
    idleMinerShare: 0,
    solvableBottleneckMs: 0,
    decisions: 0,
    savingDecisions: 0,
    savingShare: 0,
    raids: 0,
    profitableRaids: 0,
    raidLootValue: 0,
    raidLossValue: 0,
    raidNetValue: 0,
    repeatRaids: 0,
    attacksReceived: 0,
    attackReactions: 0,
    attackReactionMs: 0,
    averageAttackReactionMs: null,
    depositsLeftShare: null,
  };
}

/** Fills the shares and averages from the counters. */
export function deriveDecisionQuality(metrics: DecisionQualityMetrics): void {
  const share = (part: number, whole: number) => (whole > 0 ? part / whole : 0);
  metrics.idleMinerShare = share(metrics.idleMinerSamples, metrics.minerSamples);
  metrics.savingShare = share(metrics.savingDecisions, metrics.decisions);
  metrics.raidNetValue = metrics.raidLootValue - metrics.raidLossValue;
  metrics.averageAttackReactionMs =
    metrics.attackReactions > 0 ? metrics.attackReactionMs / metrics.attackReactions : null;
}

export function addDecisionQuality(
  target: DecisionQualityMetrics,
  source: DecisionQualityMetrics
): void {
  const shares = [target.depositsLeftShare, source.depositsLeftShare].filter(
    (value) => value !== null
  );
  target.depositsLeftShare = shares.length > 0 ? Math.min(...shares) : null;
  for (const key of [
    'minerSamples',
    'idleMinerSamples',
    'solvableBottleneckMs',
    'decisions',
    'savingDecisions',
    'raids',
    'profitableRaids',
    'raidLootValue',
    'raidLossValue',
    'repeatRaids',
    'attacksReceived',
    'attackReactions',
    'attackReactionMs',
  ] as const) {
    target[key] += source[key];
  }
  deriveDecisionQuality(target);
}

/** Collects one bot's decision quality over a run. */
export class DecisionQualityTracker {
  readonly metrics = emptyDecisionQuality();
  private readonly defensiveActionsAt: number[] = [];
  private readonly firstDeposits = new Map<string, number>();
  private readonly lastDeposits = new Map<string, number>();
  private readonly lastSample = new Map<string, { at: number; bottleneck: boolean }>();

  consumeDecision(decision: BotDecisionOutcome): void {
    this.metrics.decisions += 1;
    if (decision.resultKind === 'saving' || decision.resultKind === 'waiting') {
      this.metrics.savingDecisions += 1;
    }
    if (
      decision.resultKind === 'success' &&
      (DEFENSIVE_GOALS.includes(decision.activeGoalAfter) ||
        DEFENSIVE_GOALS.includes(decision.activeGoalBefore))
    ) {
      this.defensiveActionsAt.push(decision.decidedAt.getTime());
    }
  }

  sampleStation(stationAlias: string, quality: StationQuality, capturedAt: number): void {
    this.metrics.minerSamples += quality.miners;
    this.metrics.idleMinerSamples += quality.idleMiners;
    const previous = this.lastSample.get(stationAlias);
    if (previous?.bottleneck) {
      this.metrics.solvableBottleneckMs += Math.max(0, capturedAt - previous.at);
    }
    this.lastSample.set(stationAlias, { at: capturedAt, bottleneck: quality.solvableBottleneck });
    if (!this.firstDeposits.has(stationAlias)) {
      this.firstDeposits.set(stationAlias, quality.nearbyResources);
    }
    this.lastDeposits.set(stationAlias, quality.nearbyResources);
  }

  /** The final metrics; `battles` are all resolved attacks of the run. */
  finalize(botAlias: string, battles: readonly PlaytestBattle[]): DecisionQualityMetrics {
    const metrics = structuredClone(this.metrics);
    const byTime = [...battles].sort((a, b) => a.resolvedAt.localeCompare(b.resolvedAt));
    const lastAttackOn = new Map<string, number>();
    for (const battle of byTime) {
      const at = Date.parse(battle.resolvedAt);
      if (battle.attackerAlias === botAlias) {
        metrics.raids += 1;
        metrics.raidLootValue += battle.lootValue;
        metrics.raidLossValue += battle.lossValue;
        if (battle.lootValue > battle.lossValue) metrics.profitableRaids += 1;
        const previous = lastAttackOn.get(battle.defenderAlias);
        if (previous !== undefined && at - previous < REPEAT_RAID_WINDOW_MS) {
          metrics.repeatRaids += 1;
        }
        lastAttackOn.set(battle.defenderAlias, at);
      }
      if (battle.defenderAlias === botAlias) {
        metrics.attacksReceived += 1;
        const reaction = this.defensiveActionsAt.find((time) => time >= at);
        if (reaction !== undefined) {
          metrics.attackReactions += 1;
          metrics.attackReactionMs += reaction - at;
        }
      }
    }
    const shares = [...this.firstDeposits].flatMap(([alias, first]) =>
      first > 0 ? [(this.lastDeposits.get(alias) ?? 0) / first] : []
    );
    metrics.depositsLeftShare = shares.length > 0 ? Math.min(...shares) : null;
    deriveDecisionQuality(metrics);
    return metrics;
  }
}
