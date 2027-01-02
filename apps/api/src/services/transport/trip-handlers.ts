import type { Tx } from '../../lib/db/index.js';
import {
  deleteAsteroidAssignment,
  deleteMinedOutAsteroid,
  findAsteroidForUpdate,
  findAssignmentRouteForUpdate,
  hasAsteroidAssignments,
  listAsteroidVeins,
  sumAsteroidRemainingAmount,
  updateAsteroidAssignment,
} from '../map/index.js';
import { insertTrip, updateTripCargo, type TripRow } from '../fleet/index.js';
import {
  assignIdleMiners,
  claimMiningCargo,
  largestResource,
  sendMinersOut,
} from '../mining/index.js';
import { calcArrivesAt, calcDistance } from '../../lib/travel.js';
import { utcDay } from '../../lib/utc-day.js';
import { requireSpacecraft, WARP, warpCost } from '@orions-frontier/game-config';
import { asteroidName } from '@orions-frontier/shared';
import {
  creditStationResources,
  findStationForUpdate,
  payStationCosts,
  releaseSpacecraftClamped,
  resourcesWithRoom,
  shipsWithRoomInFlight,
} from '../station/index.js';
import { applySpeed, getStationResearchModifiers } from '../research/index.js';
import type { GameExecutionContext } from '../../lib/game-execution-context.js';
import {
  completionEventId,
  discardedResources,
  type MiningDeliveryCompletedEvent,
  type PlaytestCompletionEvent,
} from '../../lib/completion-events.js';

// Trip Handlers
//
// Each handler receives the drizzle transaction (tx) and the arrived trip row.
// Dispatched by settleTripArrival in trip-arrivals.ts.
//
// Handler → condition:
//   handleMineArrival          purpose='mine'          toType='asteroid'
//   handleMiningReturnArrival  purpose='mining_return' toType='station'

type Trip = TripRow;

// Deep Core Drilling delivers more than the asteroid loses.
const withYield = (manifest: Record<string, number>, factor: number) =>
  Object.fromEntries(
    Object.entries(manifest).map(([key, amount]) => [key, Math.floor(amount * factor)])
  );
// Each arriving miner claims one load and creates its timed mining return trip.
export async function handleMineArrival(
  tx: Tx,
  trip: Trip,
  context: GameExecutionContext
): Promise<void> {
  if (!trip.assignmentId) return;

  // Same lock order as the return leg (asteroid, then assignment), so the two never deadlock.
  await findAsteroidForUpdate(tx, trip.toId);
  const assignment = await findAssignmentRouteForUpdate(tx, trip.assignmentId);

  if (!assignment) return;
  const spacecraft = requireSpacecraft(assignment.spacecraftKey);

  // Recalled miners of the group fly back empty; the rest claim cargo.
  const groupSize = Math.min(trip.groupSize, assignment.assignedAmount);
  const activeGroupSize = Math.max(0, groupSize - assignment.recallRequestedAmount);
  const modifiers = await getStationResearchModifiers(tx, assignment.stationId);
  const effectiveCargo = spacecraft.cargo * modifiers.cargo;
  const cargoCapacity = Math.floor(activeGroupSize * effectiveCargo);
  // Smart Miners leave veins alone whose resource is already full at the station.
  const claimable = modifiers.smartMining
    ? await resourcesWithRoom(tx, assignment.stationId, modifiers.visibleResources)
    : modifiers.visibleResources;
  const claim =
    activeGroupSize === 0 || claimable.length === 0
      ? { claimedAmount: 0, cargoManifest: {} }
      : await claimMiningCargo(tx, trip.toId, cargoCapacity, claimable);
  const effectiveRate = spacecraft.miningRate * modifiers.miningRate;
  const miningHours =
    claim.claimedAmount === 0 ? 0 : claim.claimedAmount / (activeGroupSize * effectiveRate);
  const departedAt = new Date(trip.arrivesAt.getTime() + miningHours * 3_600_000);
  const distance = calcDistance(
    { x: assignment.asteroidX, y: assignment.asteroidY },
    { x: assignment.stationX, y: assignment.stationY }
  );
  const baseArrivesAt = calcArrivesAt(departedAt, distance, spacecraft.speed);
  // The outbound leg already paid for a warped way back.
  const speed = modifiers.speed * (trip.warp ? WARP.SPEED : 1);
  const arrivesAt = applySpeed(baseArrivesAt, departedAt, speed);

  await insertTrip(tx, {
    id: context.nextId('trip'),
    stationSpacecraftId: trip.stationSpacecraftId,
    assignmentId: assignment.id,
    groupSize,
    fromType: 'asteroid',
    fromId: trip.toId,
    fromX: assignment.asteroidX,
    fromY: assignment.asteroidY,
    toType: 'station',
    toId: assignment.stationId,
    toX: assignment.stationX,
    toY: assignment.stationY,
    departedAt,
    arrivesAt,
    purpose: 'mining_return',
    warp: trip.warp,
    cargoManifest: claim.claimedAmount > 0 ? withYield(claim.cargoManifest, modifiers.yield) : null,
    // Mining starts on arrival; the map orbits the asteroid from this moment.
    createdAt: trip.arrivesAt,
  });

  await updateAsteroidAssignment(tx, assignment.id, { status: 'traveling_to_station' });
}

// Starts the next outbound leg while free resources remain; otherwise the
// assignment ends and its ships become available at the station.
export async function handleMiningReturnArrival(
  tx: Tx,
  trip: Trip,
  context: GameExecutionContext
): Promise<PlaytestCompletionEvent[]> {
  let delivery: MiningDeliveryCompletedEvent | null = null;
  const events: PlaytestCompletionEvent[] = [];
  // Station first, like every station write: the reroute below locks a new asteroid and the
  // fleet row, which a player's assignment locks after this station too.
  const station = await findStationForUpdate(tx, trip.toId);
  if (trip.cargoManifest) {
    const requested = { ...trip.cargoManifest };
    const credited = await creditStationResources(tx, trip.toId, requested);
    const discarded = discardedResources(requested, credited);
    await updateTripCargo(tx, trip.id, credited, discarded);
    if (station) {
      delivery = {
        type: 'mining_delivery_completed',
        eventId: completionEventId('mining_delivery_completed', trip.id),
        occurredAt: trip.arrivesAt,
        userId: station.userId,
        stationId: trip.toId,
        tripId: trip.id,
        asteroidId: null,
        requested,
        credited,
        discarded,
        targetVisibilityVerified: true,
        asteroidExhausted: false,
        assignmentEnded: false,
        wreckName: null,
      };
      events.push(delivery);
    }
  }

  if (!trip.assignmentId) return events;

  // Serialize returns for one asteroid (trip.fromId). Without this lock, two miners
  // could both observe the other assignment and leave an exhausted asteroid behind.
  const asteroid = await findAsteroidForUpdate(tx, trip.fromId);
  if (delivery && asteroid && asteroid.kind !== 'asteroid') {
    delivery.wreckName = asteroidName(asteroid);
  }

  const assignment = await findAssignmentRouteForUpdate(tx, trip.assignmentId);

  if (!assignment) return events;
  if (delivery) delivery.asteroidId = assignment.asteroidId;
  const spacecraft = requireSpacecraft(assignment.spacecraftKey);

  // Miners only see researched veins; the asteroid itself lasts until every vein is empty.
  const modifiers = await getStationResearchModifiers(tx, assignment.stationId);
  const { visibleResources } = modifiers;
  const exhausted =
    (await sumAsteroidRemainingAmount(tx, assignment.asteroidId, visibleResources)) <= 0;
  // Smart Miners come home once every vein still left is full at the station.
  // known-limit: wrecks and freighters show every vein, so Smart Miners skip nothing there; lift if
  // salvage overflow becomes a complaint.
  const withRoom = modifiers.smartMining
    ? await resourcesWithRoom(tx, assignment.stationId, visibleResources)
    : visibleResources;
  const storageFull =
    !exhausted &&
    (withRoom.length === 0 ||
      (await sumAsteroidRemainingAmount(tx, assignment.asteroidId, withRoom)) <= 0);

  // Recalls stop the arriving miners; an exhausted asteroid or full storage stops all of them.
  const recalledAmount = Math.min(assignment.recallRequestedAmount, trip.groupSize);
  const stoppingAmount = exhausted || storageFull ? trip.groupSize : recalledAmount;
  const continuingAmount = trip.groupSize - stoppingAmount;

  if (stoppingAmount > 0) {
    await releaseSpacecraftClamped(tx, trip.stationSpacecraftId, stoppingAmount);

    const assignedAmount = assignment.assignedAmount - stoppingAmount;
    const recallRequestedAmount = assignment.recallRequestedAmount - recalledAmount;
    if (assignedAmount <= 0) {
      await deleteAsteroidAssignment(tx, assignment.id);
      if (delivery) delivery.assignmentEnded = true;
    } else {
      await updateAsteroidAssignment(tx, assignment.id, {
        assignedAmount,
        recallRequestedAmount,
        ...(recallRequestedAmount === 0 ? { recallRequestedAt: null } : {}),
      });
    }
  }

  if (exhausted || storageFull) {
    if (delivery) delivery.asteroidExhausted = exhausted;
    // Miners that came back empty still reroute to the asteroid's main resource.
    const resourceKey =
      largestResource(trip.cargoManifest ?? {}) ??
      largestResource(
        Object.fromEntries(
          (await listAsteroidVeins(tx, assignment.asteroidId, visibleResources)).map((vein) => [
            vein.resourceKey,
            vein.initialAmount,
          ])
        )
      );
    if (
      exhausted &&
      (await sumAsteroidRemainingAmount(tx, assignment.asteroidId)) <= 0 &&
      !(await hasAsteroidAssignments(tx, assignment.asteroidId))
    ) {
      await deleteMinedOutAsteroid(tx, assignment.asteroidId, utcDay(trip.arrivesAt));
    }
    // Recalled miners stay home; the rest may move on to the next asteroid. With full storage
    // only the Autonomous Mining Fleet finds them one, for a resource that still has room.
    const homeAmount = trip.groupSize - recalledAmount;
    const rerouted = await assignIdleMiners(
      tx,
      {
        stationId: assignment.stationId,
        spacecraftKey: assignment.spacecraftKey,
        amount: homeAmount,
        resourceKey,
        departedAt: trip.arrivesAt,
      },
      context
    );
    if (rerouted) events.push(rerouted);
    else if (storageFull && station && homeAmount > 0) {
      events.push({
        type: 'storage_full',
        eventId: completionEventId('storage_full', trip.id),
        occurredAt: trip.arrivesAt,
        userId: station.userId,
        stationId: assignment.stationId,
        asteroidId: assignment.asteroidId,
        spacecraftKey: assignment.spacecraftKey,
        amount: homeAmount,
      });
    }
  }

  if (continuingAmount <= 0) return events;

  // A damaged Dock grounds what no longer fits: it waits docked and keeps its job.
  const { spacecraftKey } = assignment;
  const flyingAmount = await shipsWithRoomInFlight(
    tx,
    assignment.stationId,
    { spacecraftKey, amount: continuingAmount },
    continuingAmount
  );
  const groundedAmount = continuingAmount - flyingAmount;
  if (groundedAmount > 0) {
    await releaseSpacecraftClamped(tx, trip.stationSpacecraftId, groundedAmount);
    await updateAsteroidAssignment(tx, assignment.id, {
      waitingAmount: assignment.waitingAmount + groundedAmount,
    });
  }
  if (flyingAmount === 0) return events;

  const departedAt = trip.arrivesAt;
  const home = { id: assignment.stationId, x: assignment.stationX, y: assignment.stationY };
  const target = { id: assignment.asteroidId, x: assignment.asteroidX, y: assignment.asteroidY };
  // Each cycle prepays both legs; short of Hydrogenium it flies at normal speed and warps again
  // once the stock allows. Only the switch to normal speed reaches the logbook.
  const warp =
    assignment.warp &&
    !(await payStationCosts(tx, home.id, {
      hydrogenium: warpCost(calcDistance(home, target), spacecraft.crew * flyingAmount, 2),
    }));
  if (assignment.warp && !warp && trip.warp && station) {
    events.push({
      type: 'warp_skipped',
      eventId: completionEventId('warp_skipped', trip.id),
      occurredAt: departedAt,
      userId: station.userId,
      stationId: home.id,
      spacecraftKey,
      amount: flyingAmount,
    });
  }
  await sendMinersOut(
    tx,
    {
      station: home,
      asteroid: target,
      assignmentId: assignment.id,
      stationSpacecraftId: trip.stationSpacecraftId,
      spacecraftKey,
      amount: flyingAmount,
      departedAt,
      warp,
    },
    context
  );

  await updateAsteroidAssignment(tx, assignment.id, { status: 'traveling_to_asteroid' });

  return events;
}
