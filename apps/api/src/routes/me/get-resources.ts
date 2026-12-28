import { UserResourceSummarySchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateRead } from '../../middleware/auth.js';
import {
  getDeliveredResourceRates,
  getStationResources,
  getStationStorageCapacity,
} from '../../services/station/index.js';
import { defineRoute, errorResponses } from '../../lib/route.js';

const QuerySchema = z.object({ stationId: z.uuid() });

export default defineRoute(async (app) => {
  app.get(
    '/resources',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'Get resources',
        querystring: QuerySchema,
        response: { 200: UserResourceSummarySchema, ...errorResponses },
      },
    },
    async (request) => {
      const { userId } = request.user;
      const { stationId } = request.query;
      const [resources, rates, storageCapacity] = await Promise.all([
        getStationResources(userId, stationId),
        getDeliveredResourceRates(userId, stationId),
        getStationStorageCapacity(stationId),
      ]);

      return { resources, rates, storageCapacity };
    }
  );
});
