import { StationMiningAssignmentsResponseSchema } from '@orions-frontier/shared';
import { authenticateRead } from '../../../middleware/auth.js';
import { ownStation } from '../../../services/station/index.js';
import { getStationMiningAssignments } from '../../../services/mining/index.js';
import { defineRoute, stationParams, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/mining-assignments',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'List mining assignments',
        description: 'Active mining assignments of the station.',
        params: stationParams,
        response: { 200: StationMiningAssignmentsResponseSchema, ...errorResponses },
      },
    },
    async (request) => {
      const { stationId } = request.params;
      const ownedStationId = await ownStation(request.user.userId, stationId);

      const assignments = await getStationMiningAssignments(ownedStationId, request.user.userId);

      return { assignments };
    }
  );
});
