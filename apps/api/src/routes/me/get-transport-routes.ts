import { TransportRouteSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../lib/route.js';
import { listTransportRoutes } from '../../services/transport/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/transport-routes',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'List my transport routes',
        description: 'Standing routes that start at the user’s stations.',
        response: { 200: z.array(TransportRouteSchema), ...errorResponses },
      },
    },
    async (request) => listTransportRoutes(request.user.userId)
  );
});
