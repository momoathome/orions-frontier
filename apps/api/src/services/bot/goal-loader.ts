import { getDb, type QueryDb } from '../../lib/db/index.js';
import {
  listBuildOrdersByStations,
  listStationBuildingsByStations,
  listStationResourcesByStations,
  listStationSpacecraftsByStations,
  listActiveStationsWithSectorByUser,
  getUserScannerCoverages,
} from '../station/index.js';
import { listTravelingTripsByStations } from '../fleet/index.js';
import { listUserResearch } from '../research/index.js';
import {
  countArrivedExpeditionsByUser,
  findDronePriceBaseAt,
  listMovingWorldMissionsByStations,
} from '../missions/index.js';
import { buildingKeys, defenseUpgradeKeys, isOneOf } from '@orions-frontier/shared';
import type { CrewBuilding, ResearchKey, ResearchLevels } from '@orions-frontier/shared';
import {
  calculateCrewCapacity,
  calculateCrewUsage,
  calculateStorageCapacity,
  isResearchKey,
  calculateResearchSlots,
  requireSpacecraft,
  researchModifiers,
} from '@orions-frontier/game-config';
import { WORLD_CONFIG } from '../../lib/world-config.js';
import { gameNow } from '../../lib/game-execution-context.js';
import {
  isPointVisible,
  scannerChunkBounds,
  listAsteroidAssignmentsByStations,
  listAsteroidVeinsInChunks,
} from '../map/index.js';
import { getVisibleChunkStations } from '../world/index.js';
import { getUserCombatReports, listUnresolvedCombatMissionsByUser } from '../combat/index.js';
import type { GoalBotState, StationSnapshot } from './goal-state.js';

type Rows<T extends (...args: never[]) => Promise<unknown>> = Awaited<ReturnType<T>>;
type StationRow = Rows<typeof listActiveStationsWithSectorByUser>[number];

/** One station's rows from each per-station query. */
interface StationRows {
  resources: Rows<typeof listStationResourcesByStations>;
  buildings: Rows<typeof listStationBuildingsByStations>;
  fleets: Rows<typeof listStationSpacecraftsByStations>;
  builds: Rows<typeof listBuildOrdersByStations>;
  assignments: Rows<typeof listAsteroidAssignmentsByStations>;
  trips: Rows<typeof listTravelingTripsByStations>;
  missions: Rows<typeof listMovingWorldMissionsByStations>;
  combatMissions: Rows<typeof listUnresolvedCombatMissionsByUser>;
}

export async function loadGoalBotState(
  userId: string,
  now = gameNow()
): Promise<GoalBotState | null> {
  const db = getDb();
  const ownStationRows = await listActiveStationsWithSectorByUser(db, userId);
  if (ownStationRows.length === 0) return null;

  const [own, coverages, completedExpeditions, dronePriceBaseAt] = await Promise.all([
    loadOwnStations(db, userId, ownStationRows),
    getUserScannerCoverages(userId),
    countArrivedExpeditionsByUser(db, userId),
    findDronePriceBaseAt(db, userId),
  ]);
  const world = await loadVisibleWorld(db, userId, coverages, own.research.levels, now);

  return {
    userId,
    now,
    completedExpeditions,
    dronePriceBaseAt,
    research: {
      ...own.research,
      slots: calculateResearchSlots(
        own.research.levels,
        own.stations.flatMap((station) =>
          station.buildings.filter((b) => b.buildingKey === 'laboratory').map((b) => b.level)
        )
      ),
    },
    ownStations: own.stations,
    ...world,
  };
}

/** Snapshots of the bot's stations and its research. */
async function loadOwnStations(db: QueryDb, userId: string, rows: readonly StationRow[]) {
  const stationIds = rows.map((s) => s.id);
  const [
    allResources,
    allBuildings,
    allFleets,
    allBuildOrders,
    allResearch,
    allAssignments,
    allTrips,
    allMissions,
    allCombatMissions,
  ] = await Promise.all([
    listStationResourcesByStations(db, stationIds),
    listStationBuildingsByStations(db, stationIds),
    listStationSpacecraftsByStations(db, stationIds),
    listBuildOrdersByStations(db, stationIds),
    listUserResearch(db, userId),
    listAsteroidAssignmentsByStations(db, stationIds),
    listTravelingTripsByStations(db, stationIds),
    listMovingWorldMissionsByStations(db, stationIds),
    listUnresolvedCombatMissionsByUser(db, userId),
  ]);

  const groupBy = <T>(items: readonly T[], stationIdOf: (item: T) => string) => {
    const grouped = new Map<string, T[]>();
    for (const item of items) {
      const stationId = stationIdOf(item);
      const existing = grouped.get(stationId);
      if (existing) existing.push(item);
      else grouped.set(stationId, [item]);
    }
    return (stationId: string) => grouped.get(stationId) ?? [];
  };
  const resourcesOf = groupBy(allResources, (row) => row.stationId);
  const buildingsOf = groupBy(allBuildings, (row) => row.stationId);
  const fleetsOf = groupBy(allFleets, (row) => row.stationId);
  const buildsOf = groupBy(allBuildOrders, (row) => row.stationId);
  const assignmentsOf = groupBy(allAssignments, (row) => row.stationId);
  const tripsOf = groupBy(allTrips, (row) => row.stationId);
  const missionsOf = groupBy(allMissions, (mission) => mission.originStationId);
  const combatMissionsOf = groupBy(allCombatMissions, (mission) => mission.attackerStationId);

  const levels: ResearchLevels = {};
  const active: ResearchKey[] = [];
  for (const row of allResearch) {
    if (!isResearchKey(row.technologyKey)) continue;
    if (row.level > 0) levels[row.technologyKey] = row.level;
    if (row.completesAt) active.push(row.technologyKey);
  }

  const stations = rows.map((station) =>
    toStationSnapshot(
      station,
      {
        resources: resourcesOf(station.id),
        buildings: buildingsOf(station.id),
        fleets: fleetsOf(station.id),
        builds: buildsOf(station.id),
        assignments: assignmentsOf(station.id),
        trips: tripsOf(station.id),
        missions: missionsOf(station.id),
        combatMissions: combatMissionsOf(station.id),
      },
      levels
    )
  );
  return { stations, research: { levels, active } };
}

function toStationSnapshot(
  station: StationRow,
  rows: StationRows,
  research: ResearchLevels
): StationSnapshot {
  const roomOf = (building: CrewBuilding) =>
    calculateCrewCapacity(
      building,
      rows.buildings.find((row) => row.buildingKey === building)?.level ?? 0,
      researchModifiers(research).crew
    ) -
    calculateCrewUsage(
      building,
      rows.fleets.map((f) => ({ spacecraftKey: f.spacecraftKey, amount: f.lockedAmount }))
    );
  const roomInFlight = { dock: roomOf('dock'), hangar: roomOf('hangar') };
  return {
    id: station.id,
    name: station.name,
    x: station.x,
    y: station.y,
    sectorId: station.sectorId,
    sectorX: station.sectorX,
    sectorY: station.sectorY,
    createdAt: station.createdAt,
    storageCapacity: calculateStorageCapacity(
      rows.buildings.find((building) => building.buildingKey === 'warehouse')?.level ?? 0,
      researchModifiers(research).storage
    ),
    resources: Object.fromEntries(rows.resources.map((r) => [r.resourceKey, r.amount])),
    buildings: rows.buildings.flatMap((building) =>
      isOneOf(buildingKeys, building.buildingKey)
        ? [
            {
              buildingKey: building.buildingKey,
              level: building.level,
              peakLevel: Math.max(building.level, building.peakLevel),
              upgradeEndsAt: building.upgradeEndsAt,
            },
          ]
        : []
    ),
    defense: rows.buildings.flatMap((b) =>
      isOneOf(defenseUpgradeKeys, b.buildingKey)
        ? [
            {
              upgradeKey: b.buildingKey,
              level: b.level,
              peakLevel: Math.max(b.level, b.peakLevel),
              upgradeEndsAt: b.upgradeEndsAt,
            },
          ]
        : []
    ),
    fleets: rows.fleets.map(({ spacecraftKey, amount, lockedAmount }) => {
      const { crew, crewBuilding } = requireSpacecraft(spacecraftKey);
      const startable = Math.floor(Math.max(0, roomInFlight[crewBuilding]) / crew);
      return {
        spacecraftKey,
        amount,
        lockedAmount: Math.max(lockedAmount, amount - startable),
      };
    }),
    builds: rows.builds.map((o) => ({
      spacecraftKey: o.spacecraftKey,
      amount: o.amount,
    })),
    research,
    miningAssignments: rows.assignments.map((assignment) => ({
      id: assignment.id,
      asteroidId: assignment.asteroidId,
      spacecraftKey: assignment.spacecraftKey,
      assignedAmount: assignment.assignedAmount,
      recallRequestedAmount: assignment.recallRequestedAmount,
      status: assignment.status,
    })),
    trips: rows.trips.map((trip) => ({
      id: trip.id,
      purpose: trip.purpose,
      status: trip.status,
      arrivesAt: trip.arrivesAt,
      toId: trip.toId,
    })),
    missions: rows.missions.map((m) => ({
      missionType: m.missionType,
      status: m.status,
      arrivesAt: m.arrivesAt,
      targetSectorX: m.targetSectorX,
      targetSectorY: m.targetSectorY,
    })),
    combatMissions: rows.combatMissions.map((mission) => ({
      id: mission.id,
      defenderStationId: mission.defenderStationId,
      status: mission.status,
      createdAt: mission.createdAt,
    })),
  };
}

/** Asteroids, debris and scanned stations in the union of the bot's scanner coverages. */
async function loadVisibleWorld(
  db: QueryDb,
  userId: string,
  coverages: Rows<typeof getUserScannerCoverages>,
  researchLevels: ResearchLevels,
  now: Date
) {
  const coverageBounds = scannerChunkBounds(coverages, WORLD_CONFIG.CHUNK_SIZE);
  const allBounds = coverageBounds.reduce(
    (acc, bound) => ({
      minChunkX: Math.min(acc.minChunkX, bound.minChunkX),
      maxChunkX: Math.max(acc.maxChunkX, bound.maxChunkX),
      minChunkY: Math.min(acc.minChunkY, bound.minChunkY),
      maxChunkY: Math.max(acc.maxChunkY, bound.maxChunkY),
    }),
    { minChunkX: Infinity, maxChunkX: -Infinity, minChunkY: Infinity, maxChunkY: -Infinity }
  );
  const conflictDiagnostics = { now, protectedOwnerIds: new Set<string>() };
  const [asteroidRows, viewStations, combatReports] = await Promise.all([
    coverageBounds.length > 0
      ? listAsteroidVeinsInChunks(
          db,
          coverageBounds,
          researchModifiers(researchLevels).visibleResources
        )
      : Promise.resolve([]),
    coverageBounds.length > 0
      ? getVisibleChunkStations(allBounds, userId, coverages, undefined, false, conflictDiagnostics)
      : Promise.resolve([]),
    getUserCombatReports(userId, {
      since: new Date(now.getTime() - 30 * 24 * 3_600_000),
    }),
  ]);

  // Bots act only on scanned stations; the map projection also lists unscanned ones.
  const visibleStations = viewStations.filter((station) => station.scanned);

  const visibleAsteroidsMap = new Map<string, GoalBotState['visibleAsteroids'][number]>();
  for (const row of asteroidRows) {
    if (!isPointVisible(coverages, row)) continue;
    const candidate = visibleAsteroidsMap.get(row.id) ?? {
      id: row.id,
      x: row.x,
      y: row.y,
      size: row.size,
      kind: row.kind,
      remainingByResource: {},
      remainingAmount: 0,
    };
    const resourceKey = row.resourceKey;
    candidate.remainingByResource[resourceKey] =
      (candidate.remainingByResource[resourceKey] ?? 0) + row.remainingAmount;
    candidate.remainingAmount += row.remainingAmount;
    visibleAsteroidsMap.set(row.id, candidate);
  }

  const visible = [...visibleAsteroidsMap.values()];
  // Salvagers work debris and wrecks, miners the asteroids; the goals keep them apart.
  const visibleDebris = visible
    .filter((target) => target.kind !== 'asteroid')
    .map(({ id, x, y, remainingByResource }) => ({ id, x, y, resources: remainingByResource }));

  return {
    visibleAsteroids: visible.filter((target) => target.kind === 'asteroid'),
    visibleStations,
    visibleDebris,
    combatReports,
    conflictDiagnostics: {
      protectedOwnerIds: [...conflictDiagnostics.protectedOwnerIds].sort(),
    },
  };
}
