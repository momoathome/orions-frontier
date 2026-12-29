import { AdminSectorPageSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { getSectors } from '../../../../services/admin/index.js';
import { defineRoute, errorResponses, pageQuery } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'List sectors',
        description: 'Newest first.',
        querystring: pageQuery,
        response: { 200: AdminSectorPageSchema, ...errorResponses },
      },
    },
    async (request) => getSectors(request.query)
  );
});
