import { AdminMoveTargetsSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { getMoveTargets } from '../../../../services/admin/index.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/move-targets',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'List the free slots a station can move to',
        params: idParams,
        response: { 200: AdminMoveTargetsSchema, ...errorResponses },
      },
    },
    async (request) => getMoveTargets(request.params.id)
  );
});
