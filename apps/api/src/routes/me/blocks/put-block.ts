import { BlockedUserSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { blockUser } from '../../../services/messages/index.js';

export default defineRoute(async (app) => {
  app.put(
    '/:userId',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Block a player',
        description:
          'They can no longer write to you, and their messages stay hidden from you. Idempotent.',
        params: z.object({ userId: z.uuid() }),
        response: { 200: z.array(BlockedUserSchema), ...errorResponses },
      },
    },
    async (request) => blockUser(request.user.userId, request.params.userId)
  );
});
