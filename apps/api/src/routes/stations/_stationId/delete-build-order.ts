import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { cancelBuildOrder } from '../../../services/station/index.js';
import { defineRoute, stationParams, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.delete(
    '/spacecrafts/orders/:orderId',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Cancel a spacecraft build order',
        description: 'Refunds as far as storage allows.',
        params: stationParams.extend({ orderId: z.uuid() }),
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      const { stationId, orderId } = request.params;
      await cancelBuildOrder(stationId, request.user.userId, orderId);
      return reply.status(204).send(null);
    }
  );
});
