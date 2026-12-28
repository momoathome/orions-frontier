import { z } from 'zod';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { authenticate } from '../../../middleware/auth.js';
import { revokeApiToken } from '../../../services/auth/index.js';

export default defineRoute(async (app) => {
  app.delete(
    '/:id',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Revoke an API token',
        description: 'It stops working at once.',
        params: idParams,
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await revokeApiToken(request.user.userId, request.params.id);
      return reply.status(204).send(null);
    }
  );
});
