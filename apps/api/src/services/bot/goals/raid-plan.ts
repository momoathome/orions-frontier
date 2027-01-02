import { requireSpacecraft, WARP } from '@orions-frontier/game-config';
import { AppError, resourceKeys, type AttackForecast } from '@orions-frontier/shared';
import type { BotProfile } from '../../../lib/db/schema/bot-controllers.js';
import { getAttackForecast } from '../../combat/index.js';
import { expectedDefense } from '../conflict-intel.js';
import type { GoalBotState, RaidPlan, StationSnapshot } from '../goal-state.js';
import {
  attackersToRetaliate,
  hasCooldown,
  isRaidWorthwhile,
  isRetaliationBearable,
  raidFleet,
  raidProfit,
  raidSource,
} from './conflict.js';
import { isSpared } from './military.js';
import { costValue } from './shared.js';
import { flightFuel } from './warp.js';

/** A wave that loses more than this share carries home too little to pay for it. */
const MAX_LOSS_SHARE = 0.5;
/** Each forecast costs database round trips, so only the best few targets get one. */
const MAX_FORECASTS = 3;

type Forecast = (params: {
  userId: string;
  stationId: string;
  targetStationId: string;
  fleet: Record<string, number>;
}) => Promise<AttackForecast>;

/**
 * The plan at warp, if the Hydrogenium is there and worth it. A raid must still pay and bring more
 * per hour of the fleet, which is away half as long; a retaliation must stay bearable.
 */
function withWarp(
  state: GoalBotState,
  source: StationSnapshot,
  distance: number,
  plan: RaidPlan,
  { profile, retaliation }: { profile: BotProfile; retaliation: boolean }
): RaidPlan {
  const warpFuel = flightFuel(state, source, {
    distance,
    speed: Math.min(...Object.keys(plan.fleet).map((key) => requireSpacecraft(key).speed)),
    crew: Object.entries(plan.fleet).reduce(
      (sum, [key, amount]) => sum + requireSpacecraft(key).crew * amount,
      0
    ),
    legs: 2,
    urgent: true,
  });
  if (!warpFuel) return plan;
  const warped = { ...plan, warpFuel };
  const worthIt = retaliation
    ? isRetaliationBearable(state, warped, profile)
    : isRaidWorthwhile(state, warped, profile) &&
      raidProfit(warped) * WARP.SPEED > raidProfit(plan);
  return worthIt ? warped : plan;
}

/**
 * What an attack on the most promising visible targets would bring and cost, from the same
 * forecast a player sees before launching. Loaded once per decision, before goals are scored.
 */
export async function loadRaidPlans(
  state: GoalBotState,
  profile: BotProfile,
  forecast: Forecast = getAttackForecast
): Promise<ReadonlyMap<string, RaidPlan>> {
  const attackers = attackersToRetaliate(state);
  const options = state.visibleStations
    .flatMap((target) => {
      if (target.isOwn || state.blockedRaidOwners?.has(target.ownerId)) return [];
      if (state.alliance?.memberIds.has(target.ownerId)) return [];
      if (hasCooldown(state, target.ownerId, state.now).onCooldown) return [];
      const source = raidSource(state, target.id, profile);
      if (!source) return [];
      const retaliation = attackers.has(target.ownerId);
      if (!retaliation && isSpared(state, target)) return [];
      const raid = raidFleet(state, source, profile);
      // The winner loses (defense / attack)^1.5 of its ships at most.
      const lossShare = Math.min(
        1,
        (expectedDefense(target, state) / Math.max(1, raid.attack)) ** 1.5
      );
      if (!retaliation && lossShare > MAX_LOSS_SHARE) return [];
      const distance = Math.hypot(target.x - source.x, target.y - source.y);
      return [{ target, source, retaliation, distance, ...raid, lossShare }];
    })
    .sort(
      (a, b) =>
        Number(b.retaliation) - Number(a.retaliation) ||
        b.target.visualProfile.scaleTier - a.target.visualProfile.scaleTier ||
        a.distance - b.distance ||
        a.target.id.localeCompare(b.target.id)
    )
    .slice(0, MAX_FORECASTS);

  const plans = await Promise.all(
    options.map(
      async ({
        target,
        source,
        retaliation,
        distance,
        fleet,
        attack,
        lossShare,
      }): Promise<[string, RaidPlan][]> => {
        try {
          const { winChance, loot } = await forecast({
            userId: state.userId,
            stationId: source.id,
            targetStationId: target.id,
            fleet,
          });
          const fleetValue = Object.entries(fleet).reduce(
            (sum, [key, amount]) => sum + costValue(requireSpacecraft(key).costs) * amount,
            0
          );
          const plan: RaidPlan = {
            sourceId: source.id,
            fleet,
            attack,
            winChance,
            // Only the ships that survive carry loot home.
            lootValue:
              (1 - lossShare) *
              costValue(
                resourceKeys.map((resourceKey) => ({
                  resourceKey,
                  amount: loot[resourceKey]?.min ?? 0,
                }))
              ),
            fleetValue,
            lossValue: fleetValue * lossShare,
          };
          return [[target.id, withWarp(state, source, distance, plan, { profile, retaliation })]];
        } catch (error) {
          // Out of sight or allied by now: no target, as for a player.
          if (error instanceof AppError) return [];
          throw error;
        }
      }
    )
  );
  return new Map(plans.flat());
}
