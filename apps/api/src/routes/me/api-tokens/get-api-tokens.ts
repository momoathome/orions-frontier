import { ApiTokenSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { authenticate } from '../../../middleware/auth.js';
import { listApiTokens } from '../../../services/auth/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'List my API tokens',
        description: 'Those that still work, oldest first, without the token itself.',
        response: { 200: z.array(ApiTokenSchema), ...errorResponses },
      },
    },
    async (request) => listApiTokens(request.user.userId)
  );
});
