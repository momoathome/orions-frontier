import type { BuildingKey, DefenseUpgradeKey, ResourceMap } from '@orions-frontier/shared';
import { AppError } from '@orions-frontier/shared';
import { createAsteroidAssignment, requestAsteroidAssignmentRecall } from '../mining/index.js';
import {
  buildSpacecrafts,
  startBuildingUpgrade,
  startDefenseUpgrade,
  startResearch,
} from '../station/index.js';
import { startColonization, startExpedition } from '../missions/index.js';
import { recallGarrison, startAttack, startSupport } from '../combat/index.js';
import { startTransport } from '../transport/index.js';
import {
  resolveGameExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';

/** Hydrogenium to warp the flight, paid on top by the service; without it the flight is normal. */
interface Warpable {
  warpFuel?: number | undefined;
}

export type BotIntent =
  | ({
      type: 'assign_miner';
      stationId: string;
      asteroidId: string;
      spacecraftKey: string;
      amount: number;
    } & Warpable)
  | {
      type: 'recall_miner';
      stationId: string;
      assignmentId: string;
      asteroidId: string;
      /** Ships to recall; one by default. */
      amount?: number;
    }
  | { type: 'build_spacecraft'; stationId: string; spacecraftKey: string; amount: number }
  | { type: 'upgrade_building'; stationId: string; buildingKey: BuildingKey }
  | { type: 'start_research'; stationId: string; technologyKey: string }
  | ({ type: 'start_expedition'; stationId: string; sectorX: number; sectorY: number } & Warpable)
  | ({
      type: 'start_colonization';
      stationId: string;
      slotId: string;
      cargo: ResourceMap;
      name: string;
    } & Warpable)
  | ({
      type: 'start_support';
      stationId: string;
      targetStationId: string;
      fleet: Record<string, number>;
    } & Warpable)
  | { type: 'recall_support'; stationId: string; garrisonId: string }
  | { type: 'upgrade_defense'; stationId: string; upgradeKey: DefenseUpgradeKey }
  | ({
      type: 'start_attack';
      stationId: string;
      targetStationId: string;
      fleet: Record<string, number>;
    } & Warpable)
  | ({
      type: 'start_transport';
      stationId: string;
      targetStationId: string;
      spacecraftKey: string;
      amount: number;
      cargo: ResourceMap;
    } & Warpable);

export type BotIntentRejectionKind = 'waiting' | 'saving' | 'blocked';
const PROTECTED_TARGET_RETRY_MS = 60 * 60_000;

export class BotIntentRejected extends Error {
  constructor(
    public readonly kind: BotIntentRejectionKind,
    message: string,
    public readonly retryAfterMs?: number
  ) {
    super(message);
    this.name = 'BotIntentRejected';
  }
}

function classifyDomainError(error: AppError): BotIntentRejected {
  const message = error.message;
  if (/protected from attacks/i.test(message)) {
    return new BotIntentRejected('waiting', message, PROTECTED_TARGET_RETRY_MS);
  }
  if (
    /already underway|already upgrading|already started|already running|no free (build|research) slot|not enough spacecraft|no (miner|spacecraft) is available|spacecraft available|no spacecraft of this type|not enough freighters|assigned by another request/i.test(
      message
    )
  ) {
    return new BotIntentRejected('waiting', message);
  }
  if (/insufficient|not enough hydrogenium/i.test(message)) {
    return new BotIntentRejected('saving', message);
  }
  return new BotIntentRejected('blocked', message);
}

/**
 * Execute one bot action through the same authoritative domain service used by player routes.
 * With `queue` an upgrade or research may wait for a free slot, as when a player queues it.
 */
export async function executeBotIntent(
  userId: string,
  intent: BotIntent,
  contextOrNow: GameExecutionContext | Date,
  queue = false
): Promise<void> {
  const context = resolveGameExecutionContext(contextOrNow);
  try {
    switch (intent.type) {
      case 'assign_miner':
        await createAsteroidAssignment(
          {
            userId,
            stationId: intent.stationId,
            asteroidId: intent.asteroidId,
            spacecraftKey: intent.spacecraftKey,
            assignedAmount: intent.amount,
            warp: Boolean(intent.warpFuel),
          },
          context
        );
        break;
      case 'recall_miner': {
        const recalled = await requestAsteroidAssignmentRecall(
          {
            userId,
            assignmentId: intent.assignmentId,
            asteroidId: intent.asteroidId,
            amount: intent.amount,
          },
          context
        );
        if (!recalled) throw new BotIntentRejected('waiting', 'Miner recall is already underway');
        break;
      }
      case 'build_spacecraft':
        await buildSpacecrafts(
          intent.stationId,
          userId,
          [{ spacecraftKey: intent.spacecraftKey, amount: intent.amount }],
          context
        );
        break;
      case 'upgrade_building':
        await startBuildingUpgrade(intent.stationId, intent.buildingKey, userId, context, queue);
        break;
      case 'start_research':
        await startResearch(userId, intent.stationId, intent.technologyKey, context, queue);
        break;
      case 'start_expedition':
        await startExpedition(
          {
            userId,
            stationId: intent.stationId,
            sectorX: intent.sectorX,
            sectorY: intent.sectorY,
            warp: Boolean(intent.warpFuel),
          },
          context
        );
        break;
      case 'start_colonization':
        await startColonization(
          {
            userId,
            stationId: intent.stationId,
            slotId: intent.slotId,
            cargo: intent.cargo,
            name: intent.name,
            warp: Boolean(intent.warpFuel),
          },
          context
        );
        break;
      case 'upgrade_defense':
        await startDefenseUpgrade(intent.stationId, intent.upgradeKey, userId, context, queue);
        break;
      case 'start_attack':
        await startAttack({
          userId,
          stationId: intent.stationId,
          targetStationId: intent.targetStationId,
          fleet: intent.fleet,
          warp: Boolean(intent.warpFuel),
          context,
        });
        break;
      case 'start_support':
        await startSupport({
          userId,
          stationId: intent.stationId,
          targetStationId: intent.targetStationId,
          fleet: intent.fleet,
          warp: Boolean(intent.warpFuel),
          context,
        });
        break;
      case 'recall_support':
        await recallGarrison(userId, intent.garrisonId, context);
        break;
      case 'start_transport':
        await startTransport({
          userId,
          stationId: intent.stationId,
          targetStationId: intent.targetStationId,
          spacecraftKey: intent.spacecraftKey,
          amount: intent.amount,
          cargo: intent.cargo,
          warp: Boolean(intent.warpFuel),
          context,
        });
        break;
    }
  } catch (error) {
    if (error instanceof BotIntentRejected) throw error;
    if (error instanceof AppError) throw classifyDomainError(error);
    throw error;
  }
}
