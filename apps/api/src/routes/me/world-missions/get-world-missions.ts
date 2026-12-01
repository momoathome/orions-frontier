import { z } from 'zod';
import { WorldMissionSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../middleware/auth.js';
import { getUserWorldMissions } from '../../../services/missions/index.js';
import { defineRoute, pageQuery, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'List world missions',
        querystring: pageQuery,
        response: { 200: z.array(WorldMissionSchema), ...errorResponses },
      },
    },
    async (request) => getUserWorldMissions(request.user.userId, request.query)
  );
});
