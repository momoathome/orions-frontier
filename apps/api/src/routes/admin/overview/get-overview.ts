import { z } from 'zod';
import { AdminOverviewSchema, AdminPeriodSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../middleware/auth.js';
import { getOverview } from '../../../services/admin/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

const QuerySchema = z.object({ days: z.coerce.number().pipe(AdminPeriodSchema) });

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Get the admin overview',
        description: 'Computed at most once per five minutes and period.',
        querystring: QuerySchema,
        response: { 200: AdminOverviewSchema, ...errorResponses },
      },
    },
    async (request) => getOverview(request.query.days)
  );
});
