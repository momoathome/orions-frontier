import { z } from 'zod';
import { CombatReportSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../middleware/auth.js';
import { getUserCombatReports } from '../../../services/combat/index.js';
import { defineRoute, pageQuery, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'List combat reports',
        querystring: pageQuery,
        response: { 200: z.array(CombatReportSchema), ...errorResponses },
      },
    },
    async (request) => getUserCombatReports(request.user.userId, request.query)
  );
});
