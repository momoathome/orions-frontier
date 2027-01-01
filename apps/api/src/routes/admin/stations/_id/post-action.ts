import { AdminStationActionRequestSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { applyStationAction } from '../../../../services/admin/index.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/actions',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Rename a station, move it to another free slot, or give it resources and ships',
        params: idParams,
        body: AdminStationActionRequestSchema,
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await applyStationAction(request.user.userId, request.params.id, request.body);
      return reply.status(204).send(null);
    }
  );
});
