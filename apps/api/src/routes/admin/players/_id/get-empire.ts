import { AdminPlayerEmpireSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { getPlayerEmpire } from '../../../../services/admin/index.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/empire',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Get stations, research and flights under way',
        params: idParams,
        response: { 200: AdminPlayerEmpireSchema, ...errorResponses },
      },
    },
    async (request) => getPlayerEmpire(request.params.id)
  );
});
