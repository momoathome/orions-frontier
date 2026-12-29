import { AdminPlayerAccountSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { getPlayerAccount } from '../../../../services/admin/index.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/account',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Get the account with its email address',
        params: idParams,
        response: { 200: AdminPlayerAccountSchema, ...errorResponses },
      },
    },
    async (request) => getPlayerAccount(request.params.id)
  );
});
