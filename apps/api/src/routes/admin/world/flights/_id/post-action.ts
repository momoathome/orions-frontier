import { AdminFlightActionRequestSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateAdmin } from '../../../../../middleware/auth.js';
import { applyFlightAction } from '../../../../../services/admin/index.js';
import { defineRoute, errorResponses, idParams } from '../../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/actions',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Try a flight that fails to settle again, or end it with its ships at home',
        params: idParams,
        body: AdminFlightActionRequestSchema,
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await applyFlightAction(request.user.userId, request.params.id, request.body.action);
      return reply.status(204).send(null);
    }
  );
});
