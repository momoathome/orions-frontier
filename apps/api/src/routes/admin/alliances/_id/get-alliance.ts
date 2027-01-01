import { AdminAllianceSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { getAdminAlliance } from '../../../../services/admin/index.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Get an alliance with its members and what admins did to it',
        params: idParams,
        response: { 200: AdminAllianceSchema, ...errorResponses },
      },
    },
    async (request) => getAdminAlliance(request.params.id)
  );
});
