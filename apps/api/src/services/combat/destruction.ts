import { COMBAT, investedUpgradeCosts, requireSpacecraft } from '@orions-frontier/game-config';
import { entriesOf, type ResourceMap } from '@orions-frontier/shared';
import type { Tx } from '../../lib/db/index.js';
import { deleteStationAssignments, releaseSpawnSlots } from '../map/index.js';
import {
  cancelTrip,
  deleteTransportRoutesOfStation,
  insertTrip,
  listTravelingTripsBySpacecraftForUpdate,
  updateTripCargo,
  type TripRow,
} from '../fleet/index.js';
import { resolveCombatMissionByTrip } from './repositories/combat-missions.js';
import {
  deleteGarrison,
  findGarrisonByTripForUpdate,
  listStationedGarrisonsByHomeForUpdate,
  updateGarrison,
} from './repositories/garrisons.js';
import {
  calcArrivesAt,
  calcDistance,
  interpolateWorldPosition,
  type Coordinate,
} from '../../lib/travel.js';
import { discardedResources } from '../../lib/completion-events.js';
import type { GameExecutionContext } from '../../lib/game-execution-context.js';
import { applyTravelSpeed } from '../research/index.js';
import { touchAllianceCoverage } from '../alliance/index.js';
import {
  creditStationResources,
  deleteStationQueue,
  deleteBuildOrders,
  deleteStationBuildings,
  findStation,
  listBuildingLevels,
  deleteStationResources,
  listStationResources,
  addLockedSpacecraft,
  clearStationSpacecrafts,
  listStationSpacecraftsForUpdate,
  releaseSpacecraft,
  releaseSpacecraftClamped,
  listOtherActiveStationPositionsByUser,
  updateStation,
} from '../station/index.js';

type Trip = TripRow;

const addResources = (target: ResourceMap, source: ResourceMap, factor = 1) => {
  for (const [key, amount] of entriesOf(source)) {
    const value = Math.floor(amount * factor);
    if (value > 0) target[key] = (target[key] ?? 0) + value;
  }
};

/** Adds ships to a station's fleet row as locked (still travelling) and returns the row id. */
async function addLockedShips(
  tx: Tx,
  stationId: string,
  spacecraftKey: string,
  amount: number,
  context: GameExecutionContext
): Promise<string> {
  const rowId = await addLockedSpacecraft(tx, {
    id: context.nextId('station-spacecraft'),
    stationId,
    spacecraftKey,
    amount,
    createdAt: context.now,
    updatedAt: context.now,
  });
  if (!rowId) throw new Error('Failed to relocate spacecraft');
  return rowId;
}

/**
 * Ends what a cancelled trip flew for, an attack or a garrison, and returns its ships per key;
 * combat and support trips carry a mixed fleet.
 */
export async function endTripMission(
  tx: Tx,
  trip: Trip,
  spacecraftKey: string,
  now: Date
): Promise<Record<string, number>> {
  if (trip.purpose === 'combat' || trip.purpose === 'combat_return') {
    const leg = trip.purpose === 'combat' ? 'outbound' : 'return';
    const mission = await resolveCombatMissionByTrip(tx, leg, trip.id, now);
    if (mission) {
      return (trip.purpose === 'combat' ? mission.attackerFleet : mission.attackerSurvivors) ?? {};
    }
  }
  if (trip.purpose === 'support' || trip.purpose === 'support_return') {
    // They go on as plain ships.
    const garrison = await findGarrisonByTripForUpdate(tx, trip.id);
    if (garrison) {
      await deleteGarrison(tx, garrison.id);
      return garrison.fleet;
    }
  }
  return { [spacecraftKey]: trip.groupSize };
}

/**
 * Stationed fleets keep defending: their locked ships move to the refuge's fleet rows, which
 * becomes their new home. At an own station the refuge is the host itself: the ships dock there and
 * the garrison ends. Without a refuge they are lost.
 */
async function rehomeGarrisons(
  tx: Tx,
  stationId: string,
  nearest: Refuge,
  context: GameExecutionContext
) {
  for (const garrison of await listStationedGarrisonsByHomeForUpdate(tx, stationId)) {
    const host = await findStation(tx, garrison.hostStationId);
    const refuge = host && nearest(host);
    if (!refuge) {
      await deleteGarrison(tx, garrison.id);
      continue;
    }
    for (const [spacecraftKey, amount] of Object.entries(garrison.fleet)) {
      if (amount <= 0) continue;
      const rowId = await addLockedShips(tx, refuge.id, spacecraftKey, amount, context);
      if (refuge.id === garrison.hostStationId) await releaseSpacecraft(tx, rowId, amount);
    }
    if (refuge.id === garrison.hostStationId) {
      await deleteGarrison(tx, garrison.id);
      continue;
    }
    await updateGarrison(tx, garrison.id, { homeStationId: refuge.id });
  }
}

/** The nearest surviving station of the owner, if any. */
type Refuge = (point: Coordinate) => { id: string; x: number; y: number } | undefined;

/** What a destroyed station leaves: its storage and a share of its paid upgrades. */
async function stationRemains(tx: Tx, stationId: string): Promise<ResourceMap> {
  const resources: ResourceMap = {};
  for (const row of await listStationResources(tx, stationId)) {
    addResources(resources, { [row.resourceKey]: row.amount });
  }
  for (const { buildingKey, level } of await listBuildingLevels(tx, stationId)) {
    for (const cost of investedUpgradeCosts(buildingKey, level)) {
      addResources(resources, { [cost.resourceKey]: cost.amount }, COMBAT.STATION_DEBRIS_SHARE);
    }
  }
  return resources;
}

/**
 * Cancels the trips of the station's ships and sends each ship type from where it is to the
 * nearest refuge, cargo with the first group. Without a refuge the ships are lost.
 */
async function relocateTrips(
  tx: Tx,
  station: { id: string },
  fleetRows: { id: string; spacecraftKey: string }[],
  nearest: Refuge,
  context: GameExecutionContext
) {
  const { now } = context;
  const keyByRow = new Map(fleetRows.map((row) => [row.id, row.spacecraftKey]));
  const trips =
    fleetRows.length === 0
      ? []
      : await listTravelingTripsBySpacecraftForUpdate(
          tx,
          fleetRows.map((row) => row.id)
        );
  for (const trip of trips) {
    await cancelTrip(tx, trip.id);
    const spacecraftKey = keyByRow.get(trip.stationSpacecraftId) ?? '';
    const groups = await endTripMission(tx, trip, spacecraftKey, now);
    const position = interpolateWorldPosition(trip, now);
    const target = nearest(position);
    if (!target) continue;
    let cargo = trip.cargoManifest;
    for (const [spacecraftKey, amount] of Object.entries(groups)) {
      if (amount <= 0) continue;
      const rowId = await addLockedShips(tx, target.id, spacecraftKey, amount, context);
      await insertTrip(tx, {
        id: context.nextId('trip'),
        stationSpacecraftId: rowId,
        groupSize: amount,
        fromType: 'station',
        fromId: station.id,
        fromX: position.x,
        fromY: position.y,
        toType: 'station',
        toId: target.id,
        toX: target.x,
        toY: target.y,
        departedAt: now,
        arrivesAt: await applyTravelSpeed(
          tx,
          target.id,
          calcArrivesAt(
            now,
            calcDistance(position, target),
            requireSpacecraft(spacecraftKey).speed
          ),
          now
        ),
        purpose: 'relocate',
        cargoManifest: cargo,
        createdAt: now,
      });
      cargo = null;
    }
  }
}

/**
 * Destroys a station whose integrity reached 0. Must run inside the transaction that holds the
 * station row lock, so it happens exactly once. Ships in flight relocate to the owner's nearest
 * surviving station; without one they are lost. Returns what the debris field receives.
 */
export async function destroyStation(
  tx: Tx,
  station: { id: string; userId: string },
  context: GameExecutionContext
): Promise<{ dockedShips: Map<string, number>; resources: ResourceMap }> {
  const { now } = context;
  const fleetRows = await listStationSpacecraftsForUpdate(tx, station.id);
  const dockedShips = new Map<string, number>();
  for (const row of fleetRows) {
    const docked = row.amount - row.lockedAmount;
    if (docked > 0) dockedShips.set(row.spacecraftKey, docked);
  }
  const resources = await stationRemains(tx, station.id);

  const survivors = await listOtherActiveStationPositionsByUser(tx, station.userId, station.id);
  const nearest: Refuge = (point) =>
    survivors.reduce<(typeof survivors)[number] | undefined>(
      (best, candidate) =>
        !best || calcDistance(point, candidate) < calcDistance(point, best) ? candidate : best,
      undefined
    );
  await relocateTrips(tx, station, fleetRows, nearest, context);
  await rehomeGarrisons(tx, station.id, nearest, context);

  await clearStationSpacecrafts(tx, station.id, now);
  await deleteStationBuildings(tx, station.id);
  await touchAllianceCoverage(tx, station.userId);
  await deleteStationQueue(tx, station.id);
  await deleteStationResources(tx, station.id);
  await deleteBuildOrders(tx, station.id);
  await deleteStationAssignments(tx, station.id);
  await deleteTransportRoutesOfStation(tx, station.id);
  await releaseSpawnSlots(tx, station.id);
  await updateStation(tx, station.id, { integrity: 0, integrityUpdatedAt: now, destroyedAt: now });

  return { dockedShips, resources };
}

/** Relocated ships join the target station's fleet and deliver any cargo they carried. */
export async function handleRelocateArrival(tx: Tx, trip: Trip): Promise<void> {
  if (trip.cargoManifest) {
    const credited = await creditStationResources(tx, trip.toId, { ...trip.cargoManifest });
    await updateTripCargo(tx, trip.id, credited, discardedResources(trip.cargoManifest, credited));
  }
  await releaseSpacecraftClamped(tx, trip.stationSpacecraftId, trip.groupSize);
}
