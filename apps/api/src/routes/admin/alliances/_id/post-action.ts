import { AdminAllianceActionRequestSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { applyAllianceAction } from '../../../../services/admin/index.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/actions',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Change name, description, members or founder of an alliance, or disband it',
        params: idParams,
        body: AdminAllianceActionRequestSchema,
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await applyAllianceAction(request.user.userId, request.params.id, request.body);
      return reply.status(204).send(null);
    }
  );
});
