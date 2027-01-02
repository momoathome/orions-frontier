import { AdminActionPageSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../middleware/auth.js';
import { getActionPage } from '../../../services/admin/index.js';
import { defineRoute, errorResponses, pageQuery } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'List everything admins did',
        description: 'Newest first, actions on bots included.',
        querystring: pageQuery,
        response: { 200: AdminActionPageSchema, ...errorResponses },
      },
    },
    async (request) => getActionPage(request.query)
  );
});
