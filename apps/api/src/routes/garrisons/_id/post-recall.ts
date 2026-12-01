import { GarrisonSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { recallGarrison } from '../../../services/combat/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/recall',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Recall a garrison',
        description: 'Owner only. A stationed fleet flies home. Returns the user’s garrisons.',
        params: idParams,
        response: { 200: z.array(GarrisonSchema), ...errorResponses },
      },
    },
    async (request) => recallGarrison(request.user.userId, request.params.id)
  );
});
