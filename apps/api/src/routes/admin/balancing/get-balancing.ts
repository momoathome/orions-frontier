import { z } from 'zod';
import { AdminBalancingSchema, AdminPeriodSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../middleware/auth.js';
import { getBalancing } from '../../../services/admin/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

const QuerySchema = z.object({ days: z.coerce.number().pipe(AdminPeriodSchema) });

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Get the balancing figures',
        description: 'Computed at most once per five minutes and period.',
        querystring: QuerySchema,
        response: { 200: AdminBalancingSchema, ...errorResponses },
      },
    },
    async (request) => getBalancing(request.query.days)
  );
});
