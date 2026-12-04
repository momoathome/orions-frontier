import { BlockedUserSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { unblockUser } from '../../../services/messages/index.js';

export default defineRoute(async (app) => {
  app.delete(
    '/:userId',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Unblock a player',
        description: 'Their earlier messages show again. Idempotent.',
        params: z.object({ userId: z.uuid() }),
        response: { 200: z.array(BlockedUserSchema), ...errorResponses },
      },
    },
    async (request) => unblockUser(request.user.userId, request.params.userId)
  );
});
