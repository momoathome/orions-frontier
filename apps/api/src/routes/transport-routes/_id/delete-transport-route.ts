import { TransportRouteSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { deleteUserTransportRoute } from '../../../services/transport/index.js';

export default defineRoute(async (app) => {
  app.delete(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'End a transport route',
        description:
          'Owner only. Freighters finish the current round trip and stay home. Returns the user’s routes.',
        params: idParams,
        response: { 200: z.array(TransportRouteSchema), ...errorResponses },
      },
    },
    async (request) => deleteUserTransportRoute(request.user.userId, request.params.id)
  );
});
