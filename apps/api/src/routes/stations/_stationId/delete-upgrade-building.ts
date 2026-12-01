import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { cancelBuildingUpgrade } from '../../../services/station/index.js';
import { buildingKeys } from '@orions-frontier/shared';
import { defineRoute, stationParams, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.delete(
    '/buildings/:buildingKey/upgrade',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Cancel a building upgrade',
        description: 'Refunds as far as storage allows.',
        params: stationParams.extend({ buildingKey: z.enum(buildingKeys) }),
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      const { stationId, buildingKey } = request.params;
      await cancelBuildingUpgrade(stationId, buildingKey, request.user.userId);
      return reply.status(204).send(null);
    }
  );
});
