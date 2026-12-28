import { StationBuildingsResponseSchema } from '@orions-frontier/shared';
import { authenticateRead } from '../../../middleware/auth.js';
import { getBuildSlots, getStationBuildings, ownStation } from '../../../services/station/index.js';
import { defineRoute, stationParams, errorResponses } from '../../../lib/route.js';
import { gameNow } from '../../../lib/game-execution-context.js';

export default defineRoute(async (app) => {
  app.get(
    '/buildings',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'List station buildings',
        description:
          'Effects, costs and milestones per building, plus the build slots that building and defense upgrades share.',
        params: stationParams,
        response: { 200: StationBuildingsResponseSchema, ...errorResponses },
      },
    },
    async (request) => {
      const { stationId } = request.params;
      const ownedStationId = await ownStation(request.user.userId, stationId);

      const [buildings, buildSlots] = await Promise.all([
        getStationBuildings(ownedStationId),
        getBuildSlots(ownedStationId, gameNow()),
      ]);

      return { stationId: ownedStationId, buildings, buildSlots };
    }
  );
});
