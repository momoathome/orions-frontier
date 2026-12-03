import { researchModifiers } from '@orions-frontier/game-config';
import type { QueryDb } from '../../lib/db/index.js';
import { getAllianceMemberships } from '../alliance/index.js';
import { listMiningDeliveriesSince } from '../fleet/index.js';
import { listStationAssignmentsWithAsteroid } from '../map/index.js';
import {
  countArrivedExpeditionsByUser,
  countMovingWorldMissionsByUser,
} from '../missions/index.js';
import { listUserResearch, toResearchLevels } from '../research/index.js';
import {
  highestBuildingLevels,
  listActiveStationsByUser,
  listStationSpacecraftsByStations,
} from '../station/index.js';
import type { OnboardingSnapshot } from './conditions.js';

export async function loadOnboardingSnapshot(
  db: QueryDb,
  user: { id: string; createdAt: Date }
): Promise<OnboardingSnapshot> {
  const [stations, researchRows, memberships, arrived, moving] = await Promise.all([
    listActiveStationsByUser(db, user.id),
    listUserResearch(db, user.id),
    getAllianceMemberships(db, [user.id]),
    countArrivedExpeditionsByUser(db, user.id),
    countMovingWorldMissionsByUser(db, user.id, 'expedition'),
  ]);
  const inAlliance = memberships.has(user.id);
  const expeditionsSent = arrived + moving;
  const research = toResearchLevels(researchRows);
  const researchStarted = researchRows.some((row) => row.level > 0 || row.completesAt !== null);
  const stationIds = stations.map((station) => station.id);
  if (stationIds.length === 0) {
    return {
      assignmentResources: [],
      hasDelivery: false,
      buildingLevels: {},
      research,
      researchStarted,
      spacecraft: {},
      inAlliance,
      expeditionsSent,
    };
  }

  const { visibleResources } = researchModifiers(research);
  const [buildingLevels, crafts, assignments] = await Promise.all([
    highestBuildingLevels(db, user.id),
    listStationSpacecraftsByStations(db, stationIds),
    Promise.all(
      stationIds.map((id) => listStationAssignmentsWithAsteroid(db, id, visibleResources))
    ),
  ]);
  const deliveries =
    crafts.length === 0
      ? []
      : await listMiningDeliveriesSince(
          db,
          crafts.map((craft) => craft.id),
          user.createdAt
        );

  const spacecraft: Partial<Record<string, number>> = {};
  for (const craft of crafts) {
    spacecraft[craft.spacecraftKey] = (spacecraft[craft.spacecraftKey] ?? 0) + craft.amount;
  }

  return {
    assignmentResources: assignments.flat().map((row) => row.asteroidPrimaryResourceKey),
    hasDelivery: deliveries.length > 0,
    buildingLevels,
    research,
    researchStarted,
    spacecraft,
    inAlliance,
    expeditionsSent,
  };
}
