import {
  getSpacecraft,
  requireSpacecraft,
  researchModifiers,
  WARP,
} from '@orions-frontier/game-config';
import type { BotProfile } from '../../../lib/db/schema/bot-controllers.js';
import { calcDistance, calcTravelHours } from '../../../lib/travel.js';
import type { GoalBotState, GoalResult, StationSnapshot } from '../goal-state.js';
import { STRENGTH_PARAMS } from '../profiles.js';
import { raidFleet } from './conflict.js';
import { incomingAttackAt } from './military.js';
import { flightFuel } from './warp.js';

/** A fleet that lands this close before the attack might still come second. */
const ARRIVAL_MARGIN_MS = 60_000;

/** The share of the free warships the bot lends, the best defenders first. */
function supportFleet(state: GoalBotState, station: StationSnapshot, profile: BotProfile) {
  const free = Object.entries(raidFleet(state, station, profile).fleet)
    .filter(([key]) => getSpacecraft(key)?.role === 'fighter')
    .sort(
      ([a], [b]) =>
        requireSpacecraft(b).defense - requireSpacecraft(a).defense || a.localeCompare(b)
    );
  const total = free.reduce((sum, [, amount]) => sum + amount, 0);
  let left = Math.floor(total * STRENGTH_PARAMS[state.strength].supportShare);
  const fleet: Record<string, number> = {};
  for (const [key, amount] of free) {
    const sent = Math.min(amount, left);
    if (sent > 0) fleet[key] = sent;
    left -= sent;
  }
  return fleet;
}

/**
 * Helps an attacked member of the alliance: calls a fleet home that has nothing left to defend, or
 * sends one that arrives before the attack. One fleet per attacked station, and none while an own
 * station is under attack.
 */
export function stepHelpAlly(
  state: GoalBotState,
  profile: BotProfile
): Extract<GoalResult, { type: 'success' }> | null {
  const { alliance } = state;
  if (!alliance) return null;
  const idle = alliance.fleets.find(
    (fleet) => !alliance.attacks.some((attack) => attack.stationId === fleet.hostStationId)
  );
  if (idle) {
    return {
      type: 'success',
      intent: { type: 'recall_support', stationId: idle.homeStationId, garrisonId: idle.id },
      reason: `No further attack on ${idle.hostStationName}: calling the fleet home`,
    };
  }
  if (state.ownStations.some((station) => incomingAttackAt(state, station))) return null;

  const open = alliance.attacks
    .filter(({ stationId }) => !alliance.fleets.some((fleet) => fleet.hostStationId === stationId))
    .sort((a, b) => a.arrivesAt.getTime() - b.arrivesAt.getTime());
  for (const attack of open) {
    const hoursLeft =
      (attack.arrivesAt.getTime() - ARRIVAL_MARGIN_MS - state.now.getTime()) / 3_600_000;
    const sources = [...state.ownStations].sort(
      (a, b) => calcDistance(a, attack) - calcDistance(b, attack) || a.id.localeCompare(b.id)
    );
    for (const source of sources) {
      const fleet = supportFleet(state, source, profile);
      const ships = Object.entries(fleet);
      if (ships.length === 0) continue;
      const distance = calcDistance(source, attack);
      const speed = Math.min(...ships.map(([key]) => requireSpacecraft(key).speed));
      const hours = calcTravelHours(distance, speed * researchModifiers(source.research).speed);
      const warpFuel = flightFuel(state, source, {
        distance,
        speed,
        crew: ships.reduce((sum, [key, amount]) => sum + requireSpacecraft(key).crew * amount, 0),
        legs: 1,
        urgent: hours > hoursLeft,
      });
      if (hours / (warpFuel ? WARP.SPEED : 1) > hoursLeft) continue;
      return {
        type: 'success',
        intent: {
          type: 'start_support',
          stationId: source.id,
          targetStationId: attack.stationId,
          fleet,
          warpFuel,
        },
        reason: `Helping ${attack.name} against an attack with ${ships.map(([key, amount]) => `${amount}x ${key}`).join(', ')}`,
      };
    }
  }
  return null;
}
