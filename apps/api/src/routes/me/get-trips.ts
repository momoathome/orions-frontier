import { z } from 'zod';
import { UserTripSchema } from '@orions-frontier/shared';
import { authenticateRead } from '../../middleware/auth.js';
import { getActiveUserTrips } from '../../services/transport/index.js';
import { defineRoute, errorResponses } from '../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/trips',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'List own active trips',
        description:
          'Traveling spacecraft across all own stations, for interpolated positions on the map.',
        response: { 200: z.array(UserTripSchema), ...errorResponses },
      },
    },
    async (request) => getActiveUserTrips(request.user.userId)
  );
});
