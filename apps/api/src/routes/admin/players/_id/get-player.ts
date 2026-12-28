import { AdminPlayerSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { getPlayer } from '../../../../services/admin/index.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Get the head of a player page',
        params: idParams,
        response: { 200: AdminPlayerSchema, ...errorResponses },
      },
    },
    async (request) => getPlayer(request.params.id)
  );
});
