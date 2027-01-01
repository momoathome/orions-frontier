import { ONBOARDING_MISSIONS } from '@orions-frontier/game-config';
import {
  AppError,
  asteroidName,
  buildingKeys,
  defenseUpgradeKeys,
  ErrorCode,
  isOneOf,
  type AdminHistoryEntry,
  type AdminPlayerAccount,
  type AdminPlayerEmpire,
  type AdminPlayerProgress,
  type AdminStation,
  type LogbookEntry,
  type QueuedJob,
  type Station,
  type UserRole,
  type UserStatus,
} from '@orions-frontier/shared';
import { getDb, type QueryDb } from '../../lib/db/index.js';
import { createRealtimeExecutionContext, gameNow } from '../../lib/game-execution-context.js';
import { addDays, utcDay } from '../../lib/utc-day.js';
import { getAchievements } from '../achievements/index.js';
import { findMembership, getAllianceMemberships } from '../alliance/index.js';
import {
  findFirstCountedDay,
  findUserById,
  getPlayerNotes,
  listActiveDays,
} from '../auth/index.js';
import { listCombatPartiesByIds } from '../combat/index.js';
import { listTravelingTripsWithTargetByUser } from '../fleet/index.js';
import { getLogbook } from '../logbook/index.js';
import { listMovingWorldMissionsByStations } from '../missions/index.js';
import { listNotifiableUsers } from '../notifications/index.js';
import { listClaimsByUser } from '../onboarding/index.js';
import {
  getBuildSlots,
  getResearchState,
  getStationStorageCapacity,
  getUserStations,
  listBuildOrdersByStations,
  listStationBuildingsByStations,
  listStationIdsByUser,
  listStationResourcesByStations,
  listStationSpacecraftsByStations,
} from '../station/index.js';
import { ACTIVITY_DAYS } from './players.js';
import { flightKindOf, legOf } from './universe.js';
import { getActionLog } from './action-log.js';

// The tabs of a player's page. They only read: nothing here may change what the player sees.

/** Whether the panel has a page for this account: not for bots and closed accounts. */
export const hasPage = ({ role, status }: { role: UserRole; status: UserStatus }) =>
  role !== 'bot' && status !== 'inactive';

/** The account behind a player's page; 404 for bots and closed accounts. */
async function requirePlayer(userId: string) {
  const user = await findUserById(userId);
  if (!user || !hasPage(user)) {
    throw new AppError(ErrorCode.NOT_FOUND, 'No such player');
  }
  return user;
}

export async function getPlayerProgress(
  userId: string,
  now = gameNow()
): Promise<AdminPlayerProgress> {
  const user = await requirePlayer(userId);
  const db = getDb();
  const today = utcDay(now);
  const [firstCountedDay, activeDays, claims, { unlocked }] = await Promise.all([
    findFirstCountedDay(db),
    listActiveDays(db, userId, addDays(today, 1 - ACTIVITY_DAYS)),
    listClaimsByUser(db, userId),
    getAchievements(userId),
  ]);
  return {
    today,
    signupDay: utcDay(user.createdAt),
    firstCountedDay,
    activeDays,
    missions: ONBOARDING_MISSIONS.map(({ key, optional }) => {
      const claim = claims.find((row) => row.missionKey === key);
      if (!claim) return { key, state: 'open', claimedAt: null };
      const unknown = optional === true && claim.skipped === null;
      return {
        key,
        state: unknown ? 'unknown' : claim.skipped ? 'skipped' : 'done',
        claimedAt: claim.claimedAt.toISOString(),
      };
    }),
    achievements: unlocked.map(({ key, tier, unlockedAt }) => ({ key, tier, unlockedAt })),
  };
}

const queued = ({ kind, key, targetLevel }: QueuedJob) => ({ kind, key, targetLevel });

async function loadStations(db: QueryDb, stations: Station[], now: Date): Promise<AdminStation[]> {
  if (stations.length === 0) return [];
  const ids = stations.map((station) => station.id);
  const [levels, resources, fleet, orders, details] = await Promise.all([
    listStationBuildingsByStations(db, ids),
    listStationResourcesByStations(db, ids),
    listStationSpacecraftsByStations(db, ids),
    listBuildOrdersByStations(db, ids),
    Promise.all(
      ids.map(async (id) => ({
        storageCapacity: await getStationStorageCapacity(id),
        queue: (await getBuildSlots(id, now)).queue.map(queued),
      }))
    ),
  ]);
  return stations.flatMap(({ id, name, x, y, integrity, maxIntegrity }, index) => {
    const detail = details[index];
    if (!detail) return [];
    const here = <T extends { stationId: string }>(rows: T[]) =>
      rows.filter((row) => row.stationId === id);
    /** Buildings and defenses share a table; the key tells them apart. */
    const levelsOf = <K extends string>(keys: readonly K[]) =>
      here(levels).flatMap(({ buildingKey: key, level, upgradeEndsAt }) =>
        isOneOf(keys, key)
          ? [{ key, level, upgradeEndsAt: upgradeEndsAt?.toISOString() ?? null }]
          : []
      );
    return [
      {
        id,
        name,
        x,
        y,
        integrity,
        maxIntegrity,
        ...detail,
        resources: here(resources).map(({ resourceKey: key, amount }) => ({ key, amount })),
        buildings: levelsOf(buildingKeys),
        defense: levelsOf(defenseUpgradeKeys),
        fleet: here(fleet)
          .filter((row) => row.amount > 0)
          .map(({ spacecraftKey: key, amount, lockedAmount }) => ({
            key,
            free: amount - lockedAmount,
            bound: lockedAmount,
          })),
        buildOrders: here(orders)
          .map(({ spacecraftKey: key, amount, endsAt }) => ({
            key,
            amount,
            endsAt: endsAt.toISOString(),
          }))
          .sort((a, b) => a.endsAt.localeCompare(b.endsAt)),
      },
    ];
  });
}

/** Trips and world missions under way, next arrival first. Attacks are trips too. */
async function loadUnderWay(
  db: QueryDb,
  userId: string,
  now: Date
): Promise<AdminPlayerEmpire['underWay']> {
  const stationIds = (await listStationIdsByUser(db, userId)).map((station) => station.id);
  const [trips, missions] = await Promise.all([
    listTravelingTripsWithTargetByUser(db, userId),
    stationIds.length === 0 ? [] : listMovingWorldMissionsByStations(db, stationIds),
  ]);
  const flights = [
    ...trips.map((trip) => ({
      id: trip.id,
      kind: flightKindOf(trip.purpose),
      leg: trip.departedAt > now ? ('working' as const) : legOf(trip.purpose),
      ships: trip.groupSize,
      target:
        trip.stationName ?? (trip.asteroid ? asteroidName(trip.asteroid) : 'An asteroid now gone'),
      arrivesAt: trip.arrivesAt.toISOString(),
    })),
    ...missions.map((mission) => ({
      id: mission.id,
      kind: mission.missionType,
      leg: 'out' as const,
      ships: 1,
      target: `Sector ${mission.targetSectorX}, ${mission.targetSectorY}`,
      arrivesAt: mission.arrivesAt.toISOString(),
    })),
  ];
  return flights.sort((a, b) => a.arrivesAt.localeCompare(b.arrivesAt));
}

export async function getPlayerEmpire(userId: string): Promise<AdminPlayerEmpire> {
  await requirePlayer(userId);
  const db = getDb();
  const context = createRealtimeExecutionContext();
  const [stations, research, underWay] = await Promise.all([
    getUserStations(userId).then((rows) => loadStations(db, rows, context.now)),
    getResearchState(userId, context),
    loadUnderWay(db, userId, context.now),
  ]);
  return {
    stations,
    research: research.technologies
      .filter(({ level, completesAt }) => level > 0 || completesAt !== null)
      .map(({ definition, level, completesAt }) => ({
        key: definition.key,
        level,
        upgradeEndsAt: completesAt,
      })),
    researchQueue: research.queue.map(queued),
    underWay,
  };
}

/** One entry per battle and side; the loot of a battle has an entry of its own. */
const BATTLE_TYPES: readonly LogbookEntry['type'][] = ['combat_resolved', 'combat_defended'];

/**
 * The logbook as a tool reads it, so circulars and offers of pacts come without their content, with
 * both sides added to battles.
 */
export async function getPlayerHistory(
  userId: string,
  page: { limit: number; offset: number; type?: LogbookEntry['type'] }
): Promise<AdminHistoryEntry[]> {
  await requirePlayer(userId);
  const entries = await getLogbook(userId, page, true);
  const battleOf = ({ type, combatId }: LogbookEntry) =>
    BATTLE_TYPES.includes(type) ? combatId : null;
  const combats = await listCombatPartiesByIds(
    getDb(),
    entries.flatMap((entry) => battleOf(entry) ?? [])
  );
  return entries.map((entry) => {
    const { id, type, summary, occurredAt } = entry;
    const combat = combats.find((row) => row.id === battleOf(entry));
    if (!combat) return { id, type, summary, occurredAt, combat: null };
    const attacked = combat.attacker.id === userId;
    const opponent = attacked ? combat.defender : combat.attacker;
    return {
      id,
      type,
      summary,
      occurredAt,
      combat: {
        side: attacked ? 'attacker' : 'defender',
        opponent: {
          id: opponent.id,
          name: opponent.name,
          hasPage: hasPage(opponent),
        },
        attackerStation: combat.attackerStation,
        defenderStation: combat.defenderStation,
      },
    };
  });
}

export async function getPlayerAccount(userId: string): Promise<AdminPlayerAccount> {
  const user = await requirePlayer(userId);
  const db = getDb();
  const [alliances, membership, notifiable, actions, notes] = await Promise.all([
    getAllianceMemberships(db, [userId]),
    findMembership(db, userId),
    listNotifiableUsers([userId]),
    getActionLog({ userId }),
    getPlayerNotes(userId),
  ]);
  const alliance = alliances.get(userId);
  return {
    email: user.email,
    status: user.status,
    isAdmin: user.role === 'admin',
    alliance:
      alliance && membership
        ? {
            id: membership.allianceId,
            tag: alliance.tag,
            name: alliance.name,
            role: membership.role,
          }
        : null,
    notifications: notifiable.has(userId),
    actions,
    notes,
  };
}
