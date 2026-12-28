import { FrontierResponseSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateRead } from '../../../middleware/auth.js';
import { getFrontierTargets } from '../../../services/missions/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

const QuerySchema = z.object({ stationId: z.uuid() });

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'Get frontier targets',
        querystring: QuerySchema,
        response: { 200: FrontierResponseSchema, ...errorResponses },
      },
    },
    async (request) => {
      return getFrontierTargets(request.user.userId, request.query.stationId);
    }
  );
});
