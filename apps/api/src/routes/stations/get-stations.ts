import { z } from 'zod';
import { StationSchema } from '@orions-frontier/shared';
import { authenticate } from '../../middleware/auth.js';
import { getUserStations } from '../../services/station/index.js';
import { defineRoute, errorResponses } from '../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'List own stations',
        response: { 200: z.array(StationSchema), ...errorResponses },
      },
    },
    async (request) => {
      return getUserStations(request.user.userId);
    }
  );
});
