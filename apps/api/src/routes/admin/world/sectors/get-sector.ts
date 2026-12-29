import { AdminSectorDetailSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { getSector } from '../../../../services/admin/index.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/:id',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Get a sector with its stations',
        params: idParams,
        response: { 200: AdminSectorDetailSchema, ...errorResponses },
      },
    },
    async (request) => getSector(request.params.id)
  );
});
