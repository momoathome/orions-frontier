import { BlockedUserSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { getBlockedUsers } from '../../../services/messages/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'List blocked players',
        response: { 200: z.array(BlockedUserSchema), ...errorResponses },
      },
    },
    async (request) => getBlockedUsers(request.user.userId)
  );
});
