import { SectorMapResponseSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateRead } from '../../../middleware/auth.js';
import { getSectorMap } from '../../../services/missions/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

const QuerySchema = z.object({ stationId: z.uuid() });

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'Get the sector map',
        querystring: QuerySchema,
        response: { 200: SectorMapResponseSchema, ...errorResponses },
      },
    },
    async (request) => {
      return getSectorMap(request.user.userId, request.query.stationId);
    }
  );
});
