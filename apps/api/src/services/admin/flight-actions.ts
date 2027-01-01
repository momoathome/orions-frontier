import {
  AppError,
  ErrorCode,
  type AdminFlightAction,
  type FlightKind,
  type ResourceMap,
} from '@orions-frontier/shared';
import { getDb, type Tx } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { publishUserEvent } from '../../lib/realtime.js';
import { insertAdminAction } from '../auth/index.js';
import { clearTripRetry, findTripHome } from '../fleet/index.js';
import { recordFlightEnded } from '../logbook/index.js';
import {
  bringWorldMissionHome,
  clearWorldMissionRetry,
  findWorldMissionHome,
  lockUserWorldMissions,
} from '../missions/index.js';
import { findStation } from '../station/index.js';
import { bringTripHome } from '../transport/index.js';
import { flightKindOf } from './universe.js';

interface Repair {
  kind: FlightKind;
  stationId: string;
  /** Only when the flight was ended: what its station got. */
  credited?: ResourceMap;
  /** Who else has to see that it is gone. */
  targetStationId?: string;
}

async function repairTrip(
  tx: Tx,
  id: string,
  stationId: string,
  action: AdminFlightAction,
  now: Date
): Promise<Repair | undefined> {
  if (action === 'retry_flight') {
    const trip = await clearTripRetry(tx, id);
    return trip && { kind: flightKindOf(trip.purpose), stationId };
  }
  const ended = await bringTripHome(tx, id, now);
  if (!ended) return undefined;
  const { trip, credited } = ended;
  return {
    kind: flightKindOf(trip.purpose),
    stationId,
    credited,
    ...(trip.toType === 'station' && { targetStationId: trip.toId }),
  };
}

async function repairMission(
  tx: Tx,
  id: string,
  action: AdminFlightAction,
  now: Date
): Promise<Repair | undefined> {
  if (action === 'retry_flight') {
    const mission = await clearWorldMissionRetry(tx, id);
    return mission && { kind: mission.missionType, stationId: mission.originStationId };
  }
  const ended = await bringWorldMissionHome(tx, id, now);
  return (
    ended && {
      kind: ended.mission.missionType,
      stationId: ended.home.id,
      credited: ended.credited,
    }
  );
}

/**
 * Repairs a flight that fails to settle: lets the next tick try it at once, or ends it with its
 * ships at home. Logs it, and tells the owner about an end, all or nothing.
 */
export async function applyFlightAction(
  adminId: string,
  flightId: string,
  action: AdminFlightAction,
  now = gameNow()
): Promise<void> {
  const db = getDb();
  const gone = () =>
    new AppError(ErrorCode.NOT_FOUND, 'This flight does not fail any more, or it is over');
  const tripHome = await findTripHome(db, flightId);
  const home = tripHome ?? (await findWorldMissionHome(db, flightId));
  if (!home) throw gone();
  const { userId } = home;
  const repair = await db.transaction(async (tx) => {
    // Before the flight, like an arrival; the account is not deleted meanwhile either.
    await lockUserWorldMissions(tx, userId);
    const done = tripHome
      ? await repairTrip(tx, flightId, tripHome.stationId, action, now)
      : await repairMission(tx, flightId, action, now);
    if (!done) throw gone();
    const { kind, stationId, credited } = done;
    if (credited) {
      const station = await findStation(tx, stationId);
      await recordFlightEnded(tx, {
        id: flightId,
        userId,
        stationId,
        data: { flight: kind, station: station?.name ?? '', credited },
        occurredAt: now,
      });
    }
    await insertAdminAction(tx, {
      adminId,
      userId,
      stationId,
      action,
      flight: kind,
      createdAt: now,
    });
    return done;
  });
  // A new try tells the players itself once it lands.
  if (!repair.credited) return;
  const target = repair.targetStationId && (await findStation(db, repair.targetStationId));
  for (const id of new Set([userId, ...(target ? [target.userId] : [])])) {
    publishUserEvent(id, 'transport_tick_completed', { settled: 1 });
  }
  if (!tripHome) publishUserEvent(userId, 'world_mission_recalled', { missionId: flightId });
}
