import { AdminBotActionRequestSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateAdmin } from '../../../../../middleware/auth.js';
import { applyBotAction } from '../../../../../services/admin/index.js';
import { defineRoute, errorResponses, idParams } from '../../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/actions',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Change the strength or the profile of a bot, or remove it with all its stations',
        params: idParams,
        body: AdminBotActionRequestSchema,
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await applyBotAction(request.user.userId, request.params.id, request.body);
      return reply.status(204).send(null);
    }
  );
});
