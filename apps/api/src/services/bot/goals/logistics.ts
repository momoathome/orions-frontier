import { requireSpacecraft, requirementBlockers, spacecrafts } from '@orions-frontier/game-config';
import { entriesOf } from '@orions-frontier/shared';
import { calcDistance } from '../../../lib/travel.js';
import type { GoalBotState, GoalResult, StationSnapshot } from '../goal-state.js';
import {
  canAfford,
  freeCrewCapacity,
  hasInBuild,
  isStarved,
  stationBuildingLevels,
  stationModifiers,
} from './shared.js';
import { flightFuel } from './warp.js';

/** A station above this share of its storage gives; one below the low share receives. */
const SURPLUS_SHARE = 0.7;
const SHORT_SHARE = 0.3;
const COURIER_KEY = 'courier';

const freighterKeys = spacecrafts.filter((s) => s.role === 'transport').map((s) => s.key);
const readyFreighters = (station: StationSnapshot) =>
  station.fleets.filter(
    (fleet) => freighterKeys.includes(fleet.spacecraftKey) && fleet.amount > fleet.lockedAmount
  );
const ownsFreighter = (station: StationSnapshot) =>
  station.fleets.some((fleet) => freighterKeys.includes(fleet.spacecraftKey) && fleet.amount > 0) ||
  freighterKeys.some((key) => hasInBuild(station, key));

/**
 * Bots with several stations even out their stock like players: one Courier, then surplus from a
 * full station to one short of the same resource. Same transport service, costs and rules.
 */
export function balanceStations(state: GoalBotState): GoalResult | null {
  const stations = state.ownStations;
  if (stations.length < 2) return null;

  for (const from of stations) {
    for (const fleet of readyFreighters(from)) {
      const hold = Math.floor(
        requireSpacecraft(fleet.spacecraftKey).cargo * stationModifiers(from).cargo
      );
      for (const [resourceKey, amount] of entriesOf(from.resources)) {
        if (amount < from.storageCapacity * SURPLUS_SHARE) continue;
        const to = stations.find(
          (station) =>
            station.id !== from.id &&
            (station.resources[resourceKey] ?? 0) < station.storageCapacity * SHORT_SHARE &&
            !from.trips.some((trip) => trip.purpose === 'transport' && trip.toId === station.id)
        );
        if (!to) continue;
        const freighters = fleet.amount - fleet.lockedAmount;
        const load = Math.min(
          freighters * hold,
          amount - Math.floor(from.storageCapacity / 2),
          Math.floor(to.storageCapacity / 2) - (to.resources[resourceKey] ?? 0)
        );
        if (load <= 0) continue;
        const ship = requireSpacecraft(fleet.spacecraftKey);
        const ships = Math.min(freighters, Math.ceil(load / hold));
        return {
          type: 'success',
          intent: {
            type: 'start_transport',
            stationId: from.id,
            targetStationId: to.id,
            spacecraftKey: fleet.spacecraftKey,
            amount: ships,
            cargo: { [resourceKey]: load },
            warpFuel: flightFuel(state, from, {
              distance: calcDistance(from, to),
              speed: ship.speed,
              crew: ship.crew * ships,
              legs: 2,
              alsoSpent: resourceKey === 'hydrogenium' ? load : 0,
              urgent: isStarved(to, resourceKey),
            }),
          },
          reason: `Shipping ${load} ${resourceKey} from ${from.name} to ${to.name}`,
        };
      }
    }
  }

  // One Courier is enough to start; it goes to the station with the most room in its hangar.
  if (stations.some(ownsFreighter)) return null;
  const courier = requireSpacecraft(COURIER_KEY);
  const builder = stations.find(
    (station) =>
      requirementBlockers(courier.requirements, station.research, stationBuildingLevels(station))
        .length === 0 &&
      freeCrewCapacity(station) >= courier.crew &&
      canAfford(station, courier.costs)
  );
  if (!builder) return null;
  return {
    type: 'success',
    intent: {
      type: 'build_spacecraft',
      stationId: builder.id,
      spacecraftKey: COURIER_KEY,
      amount: 1,
    },
    reason: `Building a Courier at ${builder.name} to supply the other stations`,
  };
}
