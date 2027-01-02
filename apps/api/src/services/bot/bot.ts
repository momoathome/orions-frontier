import { getDb } from '../../lib/db/index.js';
import {
  claimBotDecision,
  deleteBotController,
  goalTypes,
  listDueBots,
  updateBotController,
  type BotControllerRow,
  type BotControllerUpdate,
} from './repositories/bot-controllers.js';
import { logger as rootLogger } from '../../lib/logger.js';
import { loadGoalBotState } from './goal-loader.js';
import {
  checkUrgentMaintenance,
  determineNextStep,
  findSideStep,
  selectGoalForState,
} from './goal-lifecycle.js';
import type { GoalBotState, GoalResult, ResourceCost } from './goal-state.js';
import { BotIntentRejected, executeBotIntent } from './intent.js';
import {
  resolveGameExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';
import type { BotProfile, GoalType, StoredGoalSlot } from '../../lib/db/schema/bot-controllers.js';
import { initialStationId } from './goals/shared.js';
import { loadRaidPlans } from './goals/raid-plan.js';
import { queueAhead } from './queue-ahead.js';
import { keepCompany } from './company.js';
import { nextDecisionAt, startsVisit, visitEndsAt } from './visits.js';
import { removeDeletedPlayer } from '../alliance/index.js';
import { countMovingWorldMissionsByUser } from '../missions/index.js';
import { listQueueOfUser } from '../station/index.js';
import { AppError, ErrorCode, isOneOf, required } from '@orions-frontier/shared';
import { claimOnboardingMission, getOnboarding } from '../onboarding/index.js';
import {
  analyzeConflictOpportunities,
  type ConflictOpportunitySnapshot,
} from './goals/conflict.js';
import {
  activeGoalCommitment,
  adaptCategoryWeights,
  categoryWeightsFor,
  type CategoryWeights,
  type WeightSignal,
} from './goal-driven-v1.js';

const logger = rootLogger.child({ name: 'bots' });
const MAX_BLOCKED_INTERVALS = 5;

export type BotDecisionResultKind =
  'success' | 'waiting' | 'saving' | 'blocked' | 'complete' | 'idle' | 'failed';

export interface BotDecisionOutcome {
  botUserId: string;
  decidedAt: Date;
  strategy: string;
  profile: BotProfile;
  /** The station whose goal slot this decision belongs to; one decision per station a tick. */
  goalStationId: string | null;
  activeGoalBefore: string | null;
  activeGoalTargetBefore: string | null;
  activeGoalAfter: string | null;
  activeGoalTargetAfter: string | null;
  completedGoalType: string | null;
  action: string;
  resultKind: BotDecisionResultKind;
  reason: string;
  normalizedReason: string;
  hasProgress: boolean;
  conflictOpportunity: ConflictOpportunitySnapshot | null;
  /** The beginner chapter this decision finished by claiming its last reward. */
  onboardingChapterCompleted: number | null;
}

interface BotRun {
  decisions: SlotDecision[];
  update: BotControllerUpdate;
}

interface BotActionResult {
  action: string;
  reason: string;
  hasProgress: boolean;
  completedGoalType: string | null;
}

function normalizeBotDecisionReason(reason: string): string {
  return reason
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi, '<id>')
    .replace(/\b-?\d+(?:\.\d+)?\b/g, '<number>')
    .slice(0, 255);
}

function decisionResultKind(action: string, hasProgress: boolean): BotDecisionResultKind {
  if (hasProgress) return 'success';
  if (action.endsWith('_failed')) return 'failed';
  if (action === 'waiting' || action === 'saving' || action === 'blocked') return action;
  if (action === 'complete') return 'complete';
  return 'idle';
}

/** Derives learning signals from one decision's before/after goal state. */
function weightSignals(
  before: GoalType | null,
  after: GoalType | null,
  completedGoalType: string | null,
  resultKind: BotDecisionResultKind
): { goalType: GoalType; signal: WeightSignal }[] {
  const signals: { goalType: GoalType; signal: WeightSignal }[] = [];
  if (completedGoalType && isOneOf(goalTypes, completedGoalType)) {
    signals.push({ goalType: completedGoalType, signal: 'complete' });
  }
  if (before && !after && resultKind === 'blocked') {
    signals.push({ goalType: before, signal: 'released' });
  }
  if (after && resultKind === 'saving') signals.push({ goalType: after, signal: 'saving' });
  return signals;
}

const CLEARED_GOAL = {
  activeGoalType: null,
  activeGoalTarget: null,
  goalStartedAt: null,
  blockedCount: 0,
} satisfies BotControllerUpdate;

/** What one step did: its result kind, the action logged for it and why. */
export interface StepRun {
  type: 'success' | 'waiting' | 'saving' | 'blocked' | 'complete';
  action: string;
  reason: string;
  retryAfterMs?: number;
}

/** Executes a step's intent; a rejected or failed intent becomes the step's result. */
async function runStep(
  userId: string,
  step: GoalResult,
  context: GameExecutionContext,
  queue = false
): Promise<StepRun> {
  if (step.type !== 'success') return { type: step.type, action: step.type, reason: step.reason };
  try {
    await executeBotIntent(userId, step.intent, context, queue);
    return { type: 'success', action: step.intent.type, reason: step.reason };
  } catch (error) {
    if (error instanceof BotIntentRejected) {
      return {
        type: error.kind,
        action: error.kind,
        reason: error.message,
        retryAfterMs: error.retryAfterMs,
      };
    }
    // An unexpected error counts as blocked, so a goal that keeps failing is released.
    logger.warn({ botUserId: userId, error }, 'Bot action failed');
    return {
      type: 'blocked',
      action: `${step.intent.type}_failed`,
      reason: error instanceof Error ? error.message : 'Unknown bot error',
    };
  }
}

/** Raid blocks that still hold at `now`; expired entries are dropped. */
export function activeRaidBlocks(
  blocks: Record<string, string>,
  now: Date
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(blocks).filter(([, until]) => new Date(until).getTime() > now.getTime())
  );
}

/** Owner of a raid (`station:<id>`) or retaliation (`user:<id>`) target the bot can see. */
function targetOwnerId(state: GoalBotState, targetRef: string): string | undefined {
  const [kind, id] = targetRef.split(':');
  if (kind === 'user') return id;
  if (kind === 'station') return state.visibleStations.find((s) => s.id === id)?.ownerId;
  return undefined;
}

/** The controller update and logged result after one step toward a goal. */
export function goalOutcome(
  controller: Pick<
    BotControllerRow,
    'activeGoalType' | 'activeGoalTarget' | 'blockedCount' | 'goalStartedAt' | 'raidBlockedOwners'
  >,
  goal: { goalType: GoalType; targetRef: string; ownerId?: string },
  run: StepRun,
  now: Date
): { update: BotControllerUpdate; result: BotActionResult } {
  const result: BotActionResult = {
    action: run.action,
    reason: run.reason,
    hasProgress: run.type === 'success',
    completedGoalType: null,
  };
  if (run.type === 'complete') {
    return { update: CLEARED_GOAL, result: { ...result, completedGoalType: goal.goalType } };
  }
  // A protected owner is skipped by raid and retaliation; the bot goes on with its economy.
  if (run.retryAfterMs) {
    return {
      update: {
        ...CLEARED_GOAL,
        ...(goal.ownerId
          ? {
              raidBlockedOwners: {
                ...activeRaidBlocks(controller.raidBlockedOwners, now),
                [goal.ownerId]: new Date(now.getTime() + run.retryAfterMs).toISOString(),
              },
            }
          : {}),
      },
      result: { ...result, reason: `${run.reason}; target skipped for a while` },
    };
  }
  const isNewGoal =
    controller.activeGoalType !== goal.goalType || controller.activeGoalTarget !== goal.targetRef;
  const blockedCount = run.type === 'blocked' ? (isNewGoal ? 0 : controller.blockedCount) + 1 : 0;
  if (blockedCount >= MAX_BLOCKED_INTERVALS) {
    return {
      update: CLEARED_GOAL,
      result: {
        ...result,
        action: 'blocked',
        reason: `${run.reason}; goal released after ${MAX_BLOCKED_INTERVALS} blocked intervals`,
      },
    };
  }
  return {
    update: {
      activeGoalType: goal.goalType,
      activeGoalTarget: goal.targetRef,
      goalStartedAt: isNewGoal ? now : (controller.goalStartedAt ?? now),
      blockedCount,
      ...(run.type === 'success' ? { lastProgressAt: now } : {}),
    },
    result,
  };
}

type GoalChoice = { completedGoalType: GoalType | null } & (
  | { goal: { goalType: GoalType; targetRef: string }; step: GoalResult }
  | { goal: null; reason: string }
);

/**
 * Picks the goal to step toward: the active one, a better candidate it may give way to, or a new
 * selection once it completed or none is active.
 */
export async function chooseGoalStep(
  state: GoalBotState,
  profile: BotProfile,
  controller: Pick<
    BotControllerRow,
    'activeGoalType' | 'activeGoalTarget' | 'goalStartedAt' | 'lastProgressAt'
  >,
  weights: CategoryWeights,
  now: Date,
  stationId?: string
): Promise<GoalChoice> {
  const stepToward = async (goalType: GoalType, targetRef: string) => ({
    goal: { goalType, targetRef },
    step: await determineNextStep(state, profile, goalType, targetRef),
  });

  // Continue an active goal. Waiting and saving are valid persistent states.
  let completedGoalType: GoalType | null = null;
  if (controller.activeGoalType && controller.activeGoalTarget) {
    const active = await stepToward(controller.activeGoalType, controller.activeGoalTarget);
    if (active.step.type === 'complete') {
      completedGoalType = active.goal.goalType;
    } else {
      // Apply hysteresis while the active goal is still a generated candidate. A running mission
      // may disappear from generators; it stays bound until its commitment has faded, then the
      // mission runs on in the world while the bot pursues something else.
      if (active.step.type !== 'blocked') {
        // Progress made for an earlier goal does not count toward this one.
        const commitment = activeGoalCommitment(
          now.getTime() -
            Math.max(
              controller.lastProgressAt?.getTime() ?? 0,
              controller.goalStartedAt?.getTime() ?? now.getTime()
            )
        );
        const selection = await selectGoalForState(
          state,
          profile,
          active.goal,
          weights,
          commitment,
          stationId
        );
        const mayLeave =
          selection.activeCandidateFound || (active.step.type === 'waiting' && commitment === 0);
        if (
          mayLeave &&
          selection.selected &&
          (selection.selected.goalType !== active.goal.goalType ||
            selection.selected.targetRef !== active.goal.targetRef)
        ) {
          return {
            completedGoalType,
            ...(await stepToward(selection.selected.goalType, selection.selected.targetRef)),
          };
        }
      }
      return { completedGoalType, ...active };
    }
  }

  // Select a new goal, including saving or waiting first steps.
  const selection = await selectGoalForState(state, profile, null, weights, undefined, stationId);
  if (!selection.selected) return { completedGoalType, goal: null, reason: selection.reason };
  return {
    completedGoalType,
    ...(await stepToward(selection.selected.goalType, selection.selected.targetRef)),
  };
}

/** A station's goal slot; the home station keeps its slot in the controller's goal columns. */
type GoalSlot = Pick<
  BotControllerRow,
  'activeGoalType' | 'activeGoalTarget' | 'goalStartedAt' | 'lastProgressAt' | 'blockedCount'
>;

/** One station's decision in a tick: what it did and its goal slot before and after. */
type SlotDecision = BotActionResult & {
  stationId: string | null;
  before: GoalSlot;
  after: GoalSlot;
};

const homeSlot = (controller: GoalSlot): GoalSlot => ({
  activeGoalType: controller.activeGoalType,
  activeGoalTarget: controller.activeGoalTarget,
  goalStartedAt: controller.goalStartedAt,
  lastProgressAt: controller.lastProgressAt,
  blockedCount: controller.blockedCount,
});

const fromStoredSlot = (stored: StoredGoalSlot | undefined): GoalSlot => ({
  activeGoalType: stored?.goalType ?? null,
  activeGoalTarget: stored?.targetRef ?? null,
  goalStartedAt: stored?.goalStartedAt ? new Date(stored.goalStartedAt) : null,
  lastProgressAt: stored?.lastProgressAt ? new Date(stored.lastProgressAt) : null,
  blockedCount: stored?.blockedCount ?? 0,
});

const toStoredSlot = (slot: GoalSlot): StoredGoalSlot | null =>
  slot.activeGoalType && slot.activeGoalTarget
    ? {
        goalType: slot.activeGoalType,
        targetRef: slot.activeGoalTarget,
        goalStartedAt: slot.goalStartedAt?.toISOString() ?? null,
        lastProgressAt: slot.lastProgressAt?.toISOString() ?? null,
        blockedCount: slot.blockedCount,
      }
    : null;

const applySlotUpdate = (slot: GoalSlot, update: BotControllerUpdate): GoalSlot => ({
  activeGoalType: update.activeGoalType === undefined ? slot.activeGoalType : update.activeGoalType,
  activeGoalTarget:
    update.activeGoalTarget === undefined ? slot.activeGoalTarget : update.activeGoalTarget,
  goalStartedAt: update.goalStartedAt === undefined ? slot.goalStartedAt : update.goalStartedAt,
  lastProgressAt: update.lastProgressAt === undefined ? slot.lastProgressAt : update.lastProgressAt,
  blockedCount: update.blockedCount ?? slot.blockedCount,
});

/**
 * One decision interval: urgent maintenance and, unless that takes the interval, one step for every station toward a goal of its
 * own, the home station first. A station's success reloads the state for the next one.
 */
async function handleGoalV1(
  userId: string,
  controller: BotControllerRow,
  context: GameExecutionContext,
  known: Pick<GoalBotState, 'onboarding' | 'lastLookAt' | 'visitEndsAt'>,
  observeConflictOpportunity?: (snapshot: ConflictOpportunitySnapshot) => void
): Promise<BotRun | null> {
  const { now } = context;
  const home = homeSlot(controller);
  let homeId: string | null = null;
  let raidBlockedOwners = controller.raidBlockedOwners;
  const slotOf = (stationId: string) =>
    stationId === homeId ? home : fromStoredSlot(controller.stationGoals[stationId]);
  // What each station's goal saves for; warp leaves it alone. Goals chosen on the way are added.
  const savings = new Map<string, readonly ResourceCost[]>();
  const loadSavings = async (loaded: GoalBotState) => {
    for (const { id } of loaded.ownStations) {
      const { activeGoalType, activeGoalTarget } = slotOf(id);
      if (!activeGoalType || !activeGoalTarget) continue;
      const step = await determineNextStep(
        loaded,
        controller.profile,
        activeGoalType,
        activeGoalTarget
      );
      if (step.type === 'saving') savings.set(id, step.costs);
    }
  };
  // An attack sends ships away and starts a cooldown; any other order leaves the raid plans and
  // the surroundings as they were.
  const load = async (earlier?: GoalBotState) => {
    const loaded = await loadGoalBotState(controller, now, earlier);
    if (loaded) {
      Object.assign(loaded, known);
      loaded.blockedRaidOwners = new Set(Object.keys(activeRaidBlocks(raidBlockedOwners, now)));
      if (!earlier && homeId === null) {
        homeId = initialStationId(loaded);
        await loadSavings(loaded);
      }
      loaded.savings = savings;
      loaded.raidPlans = earlier?.raidPlans ?? (await loadRaidPlans(loaded, controller.profile));
    }
    return loaded;
  };
  let state = await load();
  if (!state || state.ownStations.length === 0) return null;

  const profile = controller.profile;
  const weights = categoryWeightsFor(profile, controller.categoryWeights);
  if (profile === 'warlord') {
    observeConflictOpportunity?.(analyzeConflictOpportunities(state, profile));
  }

  // Urgent maintenance uses the regular dispatcher and consumes this interval's action. Miner
  // flights do not: with a large fleet they come up all the time, and the goal would never move.
  const upkeep: SlotDecision[] = [];
  const maintenance = await checkUrgentMaintenance(state, profile);
  if (maintenance?.type === 'success') {
    const run = await runStep(userId, maintenance, context);
    upkeep.push({
      action: run.action,
      reason: run.reason,
      hasProgress: run.type === 'success',
      completedGoalType: null,
      stationId: homeId,
      before: home,
      after: home,
    });
    const { type } = maintenance.intent;
    const isSupport = type === 'start_support' || type === 'recall_support';
    // Help that was refused must not keep the bot from its goal for the whole visit.
    const goesOn =
      type === 'assign_miner' || type === 'recall_miner' || (isSupport && run.type !== 'success');
    if (!goesOn) return { decisions: upkeep, update: {} };
  }

  // With one station every goal is its own, as before stations had goal slots.
  const perStation = state.ownStations.length > 1;
  const stationIds = [
    ...state.ownStations.filter((station) => station.id === homeId),
    ...state.ownStations.filter((station) => station.id !== homeId),
  ].map((station) => station.id);
  const decisions: SlotDecision[] = [];
  let stale = upkeep.length > 0;
  let attacked = false;
  for (const stationId of stationIds) {
    if (stale) {
      const reloaded = await load(attacked ? undefined : state);
      if (!reloaded) break;
      state = reloaded;
      stale = false;
      attacked = false;
    }
    const slot = slotOf(stationId);
    const choice = await chooseGoalStep(
      state,
      profile,
      slot,
      weights,
      now,
      perStation ? stationId : undefined
    );
    const { completedGoalType } = choice;
    const current = completedGoalType ? applySlotUpdate(slot, CLEARED_GOAL) : slot;
    // With nothing left to do now, the bot fills the queues for the time it is away.
    const runAhead = async (reserved: readonly ResourceCost[]) => {
      if (!state) return null;
      const jobs = await listQueueOfUser(getDb(), userId);
      const step = await queueAhead(state, stationId, profile, jobs, reserved, weights);
      return step && runStep(userId, step, context, true);
    };
    if (!choice.goal) {
      const ahead = await runAhead([]);
      stale = ahead?.type === 'success';
      decisions.push({
        ...(ahead?.type === 'success'
          ? { action: ahead.action, reason: ahead.reason, hasProgress: true }
          : { action: 'wait', reason: choice.reason, hasProgress: false }),
        completedGoalType,
        stationId,
        before: slot,
        after: current,
      });
      continue;
    }
    if (choice.step.type === 'saving') savings.set(stationId, choice.step.costs);
    else savings.delete(stationId);
    const run = await runStep(userId, choice.step, context);
    stale = run.type === 'success';
    // While the goal saves, waits or is blocked, the interval goes to something else useful. It is no
    // progress of the goal, so the goal's commitment keeps fading.
    const side = await findSideStep(
      state,
      profile,
      choice.goal,
      // A rejected step, such as one without a free construction slot, waits as well.
      run.type === 'waiting' ? { type: 'waiting', reason: run.reason } : choice.step,
      weights,
      perStation ? stationId : undefined
    );
    let sideRun = side && (await runStep(userId, side, context));
    if (run.type !== 'success' && sideRun?.type !== 'success') {
      sideRun = await runAhead(choice.step.type === 'saving' ? choice.step.costs : []);
    }
    const { update, result } = goalOutcome(
      { ...current, raidBlockedOwners },
      { ...choice.goal, ownerId: targetOwnerId(state, choice.goal.targetRef) },
      run,
      now
    );
    if (update.raidBlockedOwners) raidBlockedOwners = update.raidBlockedOwners;
    if (sideRun?.type === 'success') stale = true;
    attacked =
      (run.type === 'success' && run.action === 'start_attack') ||
      (sideRun?.type === 'success' && sideRun.action === 'start_attack');
    decisions.push({
      ...result,
      ...(sideRun?.type === 'success'
        ? { action: sideRun.action, reason: sideRun.reason, hasProgress: true }
        : {}),
      completedGoalType: result.completedGoalType ?? completedGoalType,
      stationId,
      before: slot,
      after: applySlotUpdate(current, update),
    });
  }

  const homeAfter = decisions.find((decision) => decision.stationId === homeId)?.after ?? home;
  return {
    decisions: [...decisions, ...upkeep],
    update: {
      ...homeAfter,
      stationGoals: Object.fromEntries(
        decisions.flatMap((decision) => {
          const stored = decision.stationId === homeId ? null : toStoredSlot(decision.after);
          return stored && decision.stationId ? [[decision.stationId, stored]] : [];
        })
      ),
      raidBlockedOwners,
    },
  };
}

/**
 * Claims the current beginner mission once it is done, as a player would, and skips optional
 * ones it has not done; it takes no decision slot. Returns the chapter it finished, if any, and
 * the mission the bot works on next.
 */
async function claimDoneOnboarding(
  userId: string,
  context: GameExecutionContext
): Promise<{ chapter: number | null; mission: GoalBotState['onboarding'] }> {
  const state = await getOnboarding(userId, context);
  const mission = state?.missions.find((m) => m.key === state.current);
  if (!mission) return { chapter: null, mission: null };
  const current = { key: mission.key, done: mission.done };
  if (!(mission.done || mission.optional)) return { chapter: null, mission: current };
  try {
    const after = await claimOnboardingMission(userId, mission.key, context);
    const next = after?.missions.find((m) => m.key === after.current);
    return {
      chapter: next?.chapter === mission.chapter ? null : mission.chapter,
      mission: next ? { key: next.key, done: next.done } : null,
    };
  } catch (error) {
    // A full warehouse or hangar is retried on a later decision.
    if (error instanceof AppError && error.code === ErrorCode.VALIDATION_ERROR) {
      return { chapter: null, mission: current };
    }
    throw error;
  }
}

/** A bot this young may still be founding its station. */
const FOUNDING_MS = 3_600_000;

/** A bot without a station and without a settler on its way is out of the game and its alliance. */
async function retireLostBot({ userId, joinedAt }: { userId: string; joinedAt: Date }, now: Date) {
  if (now.getTime() - joinedAt.getTime() < FOUNDING_MS) return;
  const db = getDb();
  if ((await countMovingWorldMissionsByUser(db, userId, 'colonization')) > 0) return;
  await db.transaction(async (tx) => {
    await removeDeletedPlayer(tx, userId, now);
    await deleteBotController(tx, userId);
  });
}

export async function runBotDecisionTick(
  contextOrNow?: GameExecutionContext | Date,
  limit?: number
): Promise<BotDecisionOutcome[]> {
  const context = resolveGameExecutionContext(contextOrNow);
  const { now } = context;
  const db = getDb();
  const outcomes: BotDecisionOutcome[] = [];
  const due = await listDueBots(db, now, limit);

  for (const bot of due) {
    const next = nextDecisionAt(bot, now);
    const claimed = await claimBotDecision(db, bot.userId, now, next);
    if (!claimed) continue;

    const home = homeSlot(claimed);
    const idle = (action: string, reason: string): BotRun => ({
      decisions: [
        {
          action,
          reason,
          hasProgress: false,
          completedGoalType: null,
          stationId: null,
          before: home,
          after: home,
        },
      ],
      update: {},
    });
    let run = idle('wait', `Unknown bot strategy: ${claimed.strategy}`);
    let conflictOpportunity: ConflictOpportunitySnapshot | null = null;
    let onboardingChapterCompleted: number | null = null;
    let onboarding: GoalBotState['onboarding'] = null;
    try {
      ({ chapter: onboardingChapterCompleted, mission: onboarding } = await claimDoneOnboarding(
        bot.userId,
        context
      ));
    } catch (error) {
      logger.warn({ botUserId: bot.userId, error }, 'Bot onboarding claim failed');
    }
    if (startsVisit(bot, now)) {
      try {
        await keepCompany(bot.userId, now);
      } catch (error) {
        logger.warn({ botUserId: bot.userId, error }, 'Bot alliance step failed');
      }
    }
    try {
      if (claimed.strategy === 'goal_v1') {
        const played = await handleGoalV1(
          bot.userId,
          claimed,
          context,
          { onboarding, lastLookAt: bot.lastDecisionAt, visitEndsAt: visitEndsAt(bot, now) },
          (snapshot) => {
            conflictOpportunity = snapshot;
          }
        );
        run = played ?? idle('wait', 'Bot has no station');
        if (!played) await retireLostBot(bot, now);
      }
    } catch (error) {
      logger.warn({ botUserId: bot.userId, error }, 'Bot action failed');
      run = idle('wait_failed', error instanceof Error ? error.message : 'Unknown bot error');
    }

    const decisions = run.decisions.map((decision) => ({
      ...decision,
      resultKind: decisionResultKind(decision.action, decision.hasProgress),
    }));
    const lead =
      decisions.find((decision) => decision.hasProgress) ?? required(decisions[0], 'decisions[0]');
    // One failed bookkeeping write must not end the tick for every bot after this one.
    try {
      await updateBotController(db, bot.userId, {
        ...run.update,
        ...(claimed.strategy === 'goal_v1'
          ? {
              categoryWeights: adaptCategoryWeights(
                categoryWeightsFor(claimed.profile, claimed.categoryWeights),
                claimed.profile,
                decisions.flatMap((decision) =>
                  weightSignals(
                    decision.before.activeGoalType,
                    decision.after.activeGoalType,
                    decision.completedGoalType,
                    decision.resultKind
                  )
                )
              ),
            }
          : {}),
        lastAction: lead.action,
        lastReason: lead.reason.slice(0, 255),
        updatedAt: now,
      });
    } catch (error) {
      logger.warn({ botUserId: bot.userId, error }, 'Bot controller update failed');
    }
    decisions.forEach((decision, index) => {
      outcomes.push({
        botUserId: bot.userId,
        decidedAt: now,
        strategy: claimed.strategy,
        profile: claimed.profile,
        goalStationId: decision.stationId,
        activeGoalBefore: decision.before.activeGoalType,
        activeGoalTargetBefore: decision.before.activeGoalTarget,
        activeGoalAfter: decision.after.activeGoalType,
        activeGoalTargetAfter: decision.after.activeGoalTarget,
        completedGoalType: decision.completedGoalType,
        action: decision.action,
        resultKind: decision.resultKind,
        reason: decision.reason,
        normalizedReason: normalizeBotDecisionReason(decision.reason),
        hasProgress: decision.hasProgress,
        // Account-wide observations belong to the tick, not to every station's decision.
        conflictOpportunity: index === 0 ? conflictOpportunity : null,
        onboardingChapterCompleted: index === 0 ? onboardingChapterCompleted : null,
      });
    });
  }
  return outcomes;
}
