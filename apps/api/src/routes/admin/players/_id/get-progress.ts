import { AdminPlayerProgressSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { getPlayerProgress } from '../../../../services/admin/index.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/progress',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Get active days, beginner missions and achievements',
        params: idParams,
        response: { 200: AdminPlayerProgressSchema, ...errorResponses },
      },
    },
    async (request) => getPlayerProgress(request.params.id)
  );
});
