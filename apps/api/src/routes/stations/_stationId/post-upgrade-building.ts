import { StationBuildingWithDefinitionSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { startBuildingUpgrade } from '../../../services/station/index.js';
import { buildingKeys } from '@orions-frontier/shared';
import { defineRoute, stationParams, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/buildings/:buildingKey/upgrade',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Upgrade a building',
        description:
          'Pays the next level and starts it, or queues it while the build slots are busy.',
        params: stationParams.extend({ buildingKey: z.enum(buildingKeys) }),
        response: { 200: StationBuildingWithDefinitionSchema, ...errorResponses },
      },
    },
    async (request) => {
      const { stationId, buildingKey } = request.params;

      const updatedBuilding = await startBuildingUpgrade(
        stationId,
        buildingKey,
        request.user.userId,
        undefined,
        true
      );

      return updatedBuilding;
    }
  );
});
