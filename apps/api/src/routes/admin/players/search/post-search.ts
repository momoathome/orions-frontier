import { AdminPlayerPageSchema, AdminPlayerSearchSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { searchPlayers } from '../../../../services/admin/index.js';
import { defineRoute, errorResponses } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Search players',
        description:
          'One page of the list. A POST, because request URLs are logged and the text can be an email address.',
        body: AdminPlayerSearchSchema,
        response: { 200: AdminPlayerPageSchema, ...errorResponses },
      },
    },
    async (request) => searchPlayers(request.body)
  );
});
