import { GarrisonSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../lib/route.js';
import { listGarrisons } from '../../services/combat/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/garrisons',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'List my garrisons',
        description:
          'Fleets the user sent to allies and allied fleets defending the user’s stations.',
        response: { 200: z.array(GarrisonSchema), ...errorResponses },
      },
    },
    async (request) => listGarrisons(request.user.userId)
  );
});
