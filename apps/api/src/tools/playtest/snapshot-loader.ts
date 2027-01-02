import { and, asc, eq, inArray, isNotNull, isNull, ne } from 'drizzle-orm';
import {
  required,
  entriesOf,
  isOneOf,
  defenseUpgradeKeys,
  type ResearchLevels,
  type ResourceMap,
} from '@orions-frontier/shared';
import {
  calculateInfluence,
  calculateStorageCapacity as warehouseCapacity,
  isResearchKey,
  researchModifiers,
  type InfluenceInput,
} from '@orions-frontier/game-config';
import { getDb, type QueryDb } from '../../lib/db/index.js';
import { asteroidAssignments, asteroids, asteroidVeins } from '../../lib/db/schema/asteroids.js';
import { botControllers, type BotProfile } from '../../lib/db/schema/bot-controllers.js';
import { combatMissions } from '../../lib/db/schema/combat-missions.js';
import { sectors } from '../../lib/db/schema/sectors.js';
import { spacecraftBuildOrders } from '../../lib/db/schema/spacecraft-build-orders.js';
import { spacecraftTrips } from '../../lib/db/schema/spacecraft-trips.js';
import { stationBuildings } from '../../lib/db/schema/station-buildings.js';
import { userResearch } from '../../lib/db/schema/user-research.js';
import { stationResources } from '../../lib/db/schema/station-resources.js';
import { stationSpacecrafts } from '../../lib/db/schema/station-spacecrafts.js';
import { stations } from '../../lib/db/schema/stations.js';
import { users } from '../../lib/db/schema/users.js';
import { worldMissions } from '../../lib/db/schema/world-missions.js';
import type { PlaytestAliasRegistry } from './aliases.js';
import type { CollectorSnapshot } from './collector.js';
import {
  fleetLossValue,
  resourceValue,
  stationQuality,
  type PlaytestBattle,
  type StationQuality,
} from './decision-quality.js';
import type { PopulationKind } from './population.js';
import { progressFingerprint } from './progress-fingerprint.js';

interface StationAccumulator {
  resources: ResourceMap;
  resourceUnits: number;
  storageCapacityPerResource: number;
  buildingLevelTotal: number;
  defenseLevelTotal: number;
  spacecraftByKey: Record<string, number>;
  spacecraftUnits: number;
  lockedSpacecraftUnits: number;
  activeBuildingUpgrades: number;
  activeBuildOrders: number;
  activeTrips: number;
  activeWorldMissions: number;
  activeCombatMissions: number;
  activeSalvageMissions: number;
}

export interface PlaytestStationSnapshot extends StationAccumulator {
  stationAlias: string;
  ownerAlias: string;
  quality: StationQuality;
  progressFingerprint: string;
}

export interface PlaytestBotSnapshot {
  botAlias: string;
  populationKind: PopulationKind;
  profile: BotProfile;
  stationCount: number;
  resourceUnits: number;
  spacecraftUnits: number;
  lockedSpacecraftUnits: number;
  completedResearch: number;
  influence: number;
  activeWork: number;
  activeGoal: string | null;
  lastAction: string | null;
  progressFingerprint: string;
}

export interface PlaytestStateSnapshot extends CollectorSnapshot {
  bots: PlaytestBotSnapshot[];
  stations: PlaytestStationSnapshot[];
  battles: PlaytestBattle[];
  world: PlaytestWorldSnapshot;
}

export interface PlaytestWorldSnapshot {
  sectors: number;
  populationByKind: Record<string, number>;
  populationByProfile: Record<string, number>;
  stations: number;
  asteroids: number;
  asteroidResources: ResourceMap;
  debrisFields: number;
  debrisResources: ResourceMap;
}

function emptyStation(): StationAccumulator {
  return {
    resources: {},
    resourceUnits: 0,
    storageCapacityPerResource: 0,
    buildingLevelTotal: 0,
    defenseLevelTotal: 0,
    spacecraftByKey: {},
    spacecraftUnits: 0,
    lockedSpacecraftUnits: 0,
    activeBuildingUpgrades: 0,
    activeBuildOrders: 0,
    activeTrips: 0,
    activeWorldMissions: 0,
    activeCombatMissions: 0,
    activeSalvageMissions: 0,
  };
}

export function emptyWorld(): PlaytestWorldSnapshot {
  return {
    sectors: 0,
    populationByKind: {},
    populationByProfile: {},
    stations: 0,
    asteroids: 0,
    asteroidResources: {},
    debrisFields: 0,
    debrisResources: {},
  };
}

function incrementStation(
  byStation: Map<string, StationAccumulator>,
  stationId: string,
  field: Exclude<keyof StationAccumulator, 'resources' | 'spacecraftByKey'>,
  amount = 1
): void {
  const station = byStation.get(stationId);
  if (station) station[field] += amount;
}

function loadStationRows(db: QueryDb, controlledUserIds: string[]) {
  return db
    .select({
      id: stations.id,
      userId: stations.userId,
      createdAt: stations.createdAt,
      x: stations.x,
      y: stations.y,
      profile: botControllers.profile,
      activeGoal: botControllers.activeGoalType,
      lastAction: botControllers.lastAction,
      role: users.role,
    })
    .from(stations)
    .innerJoin(users, eq(users.id, stations.userId))
    .innerJoin(botControllers, eq(botControllers.userId, stations.userId))
    .where(and(inArray(stations.userId, controlledUserIds), isNull(stations.destroyedAt)));
}

async function loadSnapshotRows(db: QueryDb, stationIds: string[], userIds: string[]) {
  const [
    resourceRows,
    buildingRows,
    spacecraftRows,
    researchRows,
    buildOrderRows,
    tripRows,
    worldMissionRows,
    combatRows,
    salvageRows,
    sectorRows,
    asteroidRows,
  ] = await Promise.all([
    db
      .select({
        stationId: stationResources.stationId,
        resourceKey: stationResources.resourceKey,
        amount: stationResources.amount,
      })
      .from(stationResources)
      .where(inArray(stationResources.stationId, stationIds)),
    db
      .select({
        stationId: stationBuildings.stationId,
        buildingKey: stationBuildings.buildingKey,
        level: stationBuildings.level,
        upgradeEndsAt: stationBuildings.upgradeEndsAt,
        userId: stations.userId,
      })
      .from(stationBuildings)
      .innerJoin(stations, eq(stations.id, stationBuildings.stationId))
      .where(inArray(stationBuildings.stationId, stationIds)),
    db
      .select({
        id: stationSpacecrafts.id,
        stationId: stationSpacecrafts.stationId,
        spacecraftKey: stationSpacecrafts.spacecraftKey,
        amount: stationSpacecrafts.amount,
        lockedAmount: stationSpacecrafts.lockedAmount,
      })
      .from(stationSpacecrafts)
      .where(inArray(stationSpacecrafts.stationId, stationIds)),
    db
      .select({
        userId: userResearch.userId,
        technologyKey: userResearch.technologyKey,
        level: userResearch.level,
        completesAt: userResearch.completesAt,
      })
      .from(userResearch)
      .where(inArray(userResearch.userId, userIds)),
    db
      .select({
        stationId: spacecraftBuildOrders.stationId,
        spacecraftKey: spacecraftBuildOrders.spacecraftKey,
        amount: spacecraftBuildOrders.amount,
      })
      .from(spacecraftBuildOrders)
      .where(inArray(spacecraftBuildOrders.stationId, stationIds)),
    db
      .select({ stationId: stationSpacecrafts.stationId })
      .from(spacecraftTrips)
      .innerJoin(stationSpacecrafts, eq(stationSpacecrafts.id, spacecraftTrips.stationSpacecraftId))
      .where(
        and(
          inArray(stationSpacecrafts.stationId, stationIds),
          eq(spacecraftTrips.status, 'traveling')
        )
      ),
    db
      .select({ stationId: worldMissions.originStationId })
      .from(worldMissions)
      .where(and(inArray(worldMissions.userId, userIds), eq(worldMissions.status, 'traveling'))),
    db
      .select({ stationId: combatMissions.attackerStationId })
      .from(combatMissions)
      .where(and(inArray(combatMissions.userId, userIds), ne(combatMissions.status, 'resolved'))),
    // Salvage runs on the mining path: an assignment at debris is an active salvage.
    db
      .select({ stationId: asteroidAssignments.stationId })
      .from(asteroidAssignments)
      .innerJoin(asteroids, eq(asteroids.id, asteroidAssignments.asteroidId))
      .where(and(inArray(asteroidAssignments.stationId, stationIds), eq(asteroids.kind, 'debris'))),
    db.select({ id: sectors.id }).from(sectors),
    db
      .select({
        asteroidId: asteroids.id,
        kind: asteroids.kind,
        x: asteroids.x,
        y: asteroids.y,
        resourceKey: asteroidVeins.resourceKey,
        remainingAmount: asteroidVeins.remainingAmount,
      })
      .from(asteroids)
      .leftJoin(asteroidVeins, eq(asteroidVeins.asteroidId, asteroids.id)),
  ]);
  return {
    resourceRows,
    buildingRows,
    spacecraftRows,
    researchRows,
    buildOrderRows,
    tripRows,
    worldMissionRows,
    combatRows,
    salvageRows,
    sectorRows,
    asteroidRows,
  };
}

type SnapshotRows = Awaited<ReturnType<typeof loadSnapshotRows>>;
type StationRow = Awaited<ReturnType<typeof loadStationRows>>[number];
interface ResearchSummary {
  levels: ResearchLevels;
  completed: number;
  active: number;
}

function accumulateStations(
  {
    resourceRows,
    buildingRows,
    spacecraftRows,
    researchRows,
    buildOrderRows,
    tripRows,
    worldMissionRows,
    combatRows,
    salvageRows,
  }: SnapshotRows,
  stationIds: string[]
): {
  byStation: Map<string, StationAccumulator>;
  influenceInputs: Map<string, InfluenceInput>;
  researchByUser: Map<string, ResearchSummary>;
} {
  const byStation = new Map(stationIds.map((stationId) => [stationId, emptyStation()]));
  for (const resource of resourceRows) {
    const station = required(
      byStation.get(resource.stationId),
      'byStation.get(resource.stationId)'
    );
    station.resources[resource.resourceKey] = resource.amount;
    station.resourceUnits += resource.amount;
  }
  const hardenedStorage = new Map(
    researchRows
      .filter((research) => research.technologyKey === 'hardened_storage')
      .map((research) => [research.userId, research.level])
  );
  for (const building of buildingRows) {
    if (building.buildingKey === 'warehouse') {
      required(
        byStation.get(building.stationId),
        'byStation.get(building.stationId)'
      ).storageCapacityPerResource = warehouseCapacity(
        building.level,
        researchModifiers({ hardened_storage: hardenedStorage.get(building.userId) ?? 0 }).storage
      );
    }
    const defense = isOneOf(defenseUpgradeKeys, building.buildingKey);
    incrementStation(
      byStation,
      building.stationId,
      defense ? 'defenseLevelTotal' : 'buildingLevelTotal',
      building.level
    );
    if (building.upgradeEndsAt) {
      incrementStation(byStation, building.stationId, 'activeBuildingUpgrades');
    }
  }
  for (const spacecraft of spacecraftRows) {
    const station = required(
      byStation.get(spacecraft.stationId),
      'byStation.get(spacecraft.stationId)'
    );
    station.spacecraftByKey[spacecraft.spacecraftKey] =
      (station.spacecraftByKey[spacecraft.spacecraftKey] ?? 0) + spacecraft.amount;
    incrementStation(byStation, spacecraft.stationId, 'spacecraftUnits', spacecraft.amount);
    incrementStation(
      byStation,
      spacecraft.stationId,
      'lockedSpacecraftUnits',
      spacecraft.lockedAmount
    );
  }
  const influenceInputs = new Map<string, InfluenceInput>(
    stationIds.map((id) => [id, { levels: [], research: {}, spacecrafts: [] }])
  );
  for (const building of buildingRows) {
    influenceInputs
      .get(building.stationId)
      ?.levels.push({ key: building.buildingKey, level: building.level });
  }
  for (const spacecraft of spacecraftRows) {
    influenceInputs
      .get(spacecraft.stationId)
      ?.spacecrafts.push({ key: spacecraft.spacecraftKey, amount: spacecraft.amount });
  }
  // Research is account-wide, so it counts per bot, not per station.
  const researchByUser = new Map<string, ResearchSummary>();
  for (const research of researchRows) {
    const entry = researchByUser.get(research.userId) ?? { levels: {}, completed: 0, active: 0 };
    if (isResearchKey(research.technologyKey))
      entry.levels[research.technologyKey] = research.level;
    entry.completed += research.level;
    if (research.completesAt) entry.active += 1;
    researchByUser.set(research.userId, entry);
  }
  for (const order of buildOrderRows) {
    incrementStation(byStation, order.stationId, 'activeBuildOrders');
  }
  for (const trip of tripRows) incrementStation(byStation, trip.stationId, 'activeTrips');
  for (const mission of worldMissionRows) {
    incrementStation(byStation, mission.stationId, 'activeWorldMissions');
  }
  for (const mission of combatRows) {
    incrementStation(byStation, mission.stationId, 'activeCombatMissions');
  }
  for (const mission of salvageRows) {
    incrementStation(byStation, mission.stationId, 'activeSalvageMissions');
  }
  return { byStation, influenceInputs, researchByUser };
}

/** Decision quality per station; not part of the fingerprint, which tracks the bot's own progress. */
function stationQualities(
  orderedStations: StationRow[],
  rows: SnapshotRows,
  byStation: Map<string, StationAccumulator>,
  researchByUser: Map<string, ResearchSummary>
): Map<string, StationQuality> {
  const deposits = rows.asteroidRows
    .filter((row) => row.kind === 'asteroid' && (row.remainingAmount ?? 0) > 0)
    .map((row) => ({ x: row.x, y: row.y, amount: row.remainingAmount ?? 0 }));
  return new Map(
    orderedStations.map((station) => {
      const values = required(byStation.get(station.id), 'byStation.get(station.id)');
      const own = (row: { stationId: string }) => row.stationId === station.id;
      return [
        station.id,
        stationQuality({
          x: station.x,
          y: station.y,
          resources: values.resources,
          storageCapacity: values.storageCapacityPerResource,
          buildings: rows.buildingRows.filter(own),
          fleets: rows.spacecraftRows.filter(own),
          builds: rows.buildOrderRows.filter(own),
          research: researchByUser.get(station.userId)?.levels ?? {},
          deposits,
        }),
      ];
    })
  );
}

/** Every resolved attack between controlled bots so far, oldest first. */
async function loadBattles(
  db: QueryDb,
  userIds: string[],
  aliases: PlaytestAliasRegistry
): Promise<PlaytestBattle[]> {
  const rows = await db
    .select({
      attackerId: combatMissions.userId,
      defenderId: stations.userId,
      resolvedAt: combatMissions.resolvedAt,
      fleet: combatMissions.attackerFleet,
      survivors: combatMissions.attackerSurvivors,
      loot: combatMissions.loot,
    })
    .from(combatMissions)
    .innerJoin(stations, eq(stations.id, combatMissions.defenderStationId))
    .where(and(inArray(combatMissions.userId, userIds), isNotNull(combatMissions.resolvedAt)))
    .orderBy(asc(combatMissions.resolvedAt), asc(combatMissions.id));
  return rows.flatMap((row) =>
    row.resolvedAt && row.survivors
      ? [
          {
            attackerAlias: aliases.user(row.attackerId),
            defenderAlias: aliases.user(row.defenderId),
            resolvedAt: row.resolvedAt.toISOString(),
            lootValue: resourceValue(row.loot ?? {}),
            lossValue: fleetLossValue(row.fleet, row.survivors),
          },
        ]
      : []
  );
}

function toStationSnapshots(
  orderedStations: StationRow[],
  byStation: Map<string, StationAccumulator>,
  qualities: Map<string, StationQuality>,
  aliases: PlaytestAliasRegistry
): PlaytestStationSnapshot[] {
  return orderedStations.map((station): PlaytestStationSnapshot => {
    const values = required(byStation.get(station.id), 'byStation.get(station.id)');
    const normalizedResources: ResourceMap = {};
    for (const [key, amount] of entriesOf(values.resources).sort(([left], [right]) =>
      left.localeCompare(right)
    )) {
      normalizedResources[key] = amount;
    }
    const reportValues = {
      ...values,
      resources: normalizedResources,
      spacecraftByKey: Object.fromEntries(
        Object.entries(values.spacecraftByKey).sort(([left], [right]) => left.localeCompare(right))
      ),
    };
    return {
      stationAlias: aliases.station(station.id),
      ownerAlias: aliases.user(station.userId),
      ...reportValues,
      quality: required(qualities.get(station.id), 'qualities.get(station.id)'),
      progressFingerprint: progressFingerprint(reportValues),
    };
  });
}

function toBotSnapshots(
  stationRows: StationRow[],
  stationSnapshots: PlaytestStationSnapshot[],
  influenceInputs: Map<string, InfluenceInput>,
  researchByUser: Map<string, ResearchSummary>,
  aliases: PlaytestAliasRegistry
): PlaytestBotSnapshot[] {
  const stationRowsByUser = new Map<string, StationRow[]>();
  for (const station of stationRows) {
    const rows = stationRowsByUser.get(station.userId) ?? [];
    rows.push(station);
    stationRowsByUser.set(station.userId, rows);
  }
  return [...stationRowsByUser.entries()]
    .map(([userId, ownedStations]): PlaytestBotSnapshot => {
      const primary = required(ownedStations[0], `stations of ${userId}`);
      const owned = stationSnapshots.filter(
        (station) => station.ownerAlias === aliases.user(userId)
      );
      const activeWork =
        owned.reduce(
          (sum, station) =>
            sum +
            station.activeBuildingUpgrades +
            station.activeBuildOrders +
            station.activeTrips +
            station.activeWorldMissions +
            station.activeCombatMissions +
            station.activeSalvageMissions,
          0
        ) + (researchByUser.get(userId)?.active ?? 0);
      const values = {
        stationCount: owned.length,
        resourceUnits: owned.reduce((sum, station) => sum + station.resourceUnits, 0),
        spacecraftUnits: owned.reduce((sum, station) => sum + station.spacecraftUnits, 0),
        lockedSpacecraftUnits: owned.reduce(
          (sum, station) => sum + station.lockedSpacecraftUnits,
          0
        ),
        completedResearch: researchByUser.get(userId)?.completed ?? 0,
        influence: calculateInfluence({
          levels: ownedStations.flatMap((station) => influenceInputs.get(station.id)?.levels ?? []),
          research: researchByUser.get(userId)?.levels ?? {},
          spacecrafts: ownedStations.flatMap(
            (station) => influenceInputs.get(station.id)?.spacecrafts ?? []
          ),
        }).total,
        activeWork,
        activeGoal: primary.activeGoal,
        lastAction: primary.lastAction,
      };
      return {
        botAlias: aliases.user(userId),
        populationKind: primary.role === 'bot' ? 'resident_bot' : 'synthetic_player',
        profile: primary.profile,
        ...values,
        progressFingerprint: progressFingerprint({
          ...values,
          stations: owned.map((station) => station.progressFingerprint),
        }),
      };
    })
    .sort((left, right) => left.botAlias.localeCompare(right.botAlias));
}

function summarizeWorld(
  { sectorRows, asteroidRows }: SnapshotRows,
  bots: PlaytestBotSnapshot[],
  stationCount: number
): PlaytestWorldSnapshot {
  const asteroidResources: ResourceMap = {};
  const debrisResources: ResourceMap = {};
  const asteroidIds = new Set<string>();
  const debrisIds = new Set<string>();
  for (const asteroid of asteroidRows) {
    const isDebris = asteroid.kind === 'debris';
    (isDebris ? debrisIds : asteroidIds).add(asteroid.asteroidId);
    if (asteroid.resourceKey && (asteroid.remainingAmount ?? 0) > 0) {
      const totals = isDebris ? debrisResources : asteroidResources;
      const key = asteroid.resourceKey;
      totals[key] = (totals[key] ?? 0) + (asteroid.remainingAmount ?? 0);
    }
  }
  const populationByKind: Record<string, number> = {};
  const populationByProfile: Record<string, number> = {};
  for (const bot of bots) {
    populationByKind[bot.populationKind] = (populationByKind[bot.populationKind] ?? 0) + 1;
    populationByProfile[bot.profile] = (populationByProfile[bot.profile] ?? 0) + 1;
  }
  return {
    sectors: sectorRows.length,
    populationByKind,
    populationByProfile,
    stations: stationCount,
    asteroids: asteroidIds.size,
    asteroidResources,
    debrisFields: debrisIds.size,
    debrisResources,
  };
}

export async function loadPlaytestSnapshot(
  now: Date,
  aliases: PlaytestAliasRegistry
): Promise<PlaytestStateSnapshot> {
  const db = getDb();
  const controlledUserIds = aliases.userIds();
  if (controlledUserIds.length === 0) {
    return {
      capturedAt: now.toISOString(),
      bots: [],
      stations: [],
      battles: [],
      world: emptyWorld(),
    };
  }
  const stationRows = await loadStationRows(db, controlledUserIds);
  const userIds = [...new Set(stationRows.map((station) => station.userId))];
  const stationIds = stationRows.map((station) => station.id);
  if (stationIds.length === 0) {
    return {
      capturedAt: now.toISOString(),
      bots: [],
      stations: [],
      battles: [],
      world: emptyWorld(),
    };
  }

  const orderedStations = [...stationRows].sort(
    (left, right) =>
      aliases.user(left.userId).localeCompare(aliases.user(right.userId)) ||
      left.createdAt.getTime() - right.createdAt.getTime() ||
      left.id.localeCompare(right.id)
  );
  for (const station of orderedStations) aliases.registerStation(station.userId, station.id);

  const rows = await loadSnapshotRows(db, stationIds, userIds);
  const { byStation, influenceInputs, researchByUser } = accumulateStations(rows, stationIds);
  const stationSnapshots = toStationSnapshots(
    orderedStations,
    byStation,
    stationQualities(orderedStations, rows, byStation, researchByUser),
    aliases
  );
  const bots = toBotSnapshots(
    stationRows,
    stationSnapshots,
    influenceInputs,
    researchByUser,
    aliases
  );
  return {
    capturedAt: now.toISOString(),
    bots,
    stations: stationSnapshots,
    battles: await loadBattles(db, controlledUserIds, aliases),
    world: summarizeWorld(rows, bots, stationRows.length),
  };
}
