import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { readConversation } from '../../../services/messages/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/:userId/read',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Mark a conversation read',
        description: 'Marks every unread message of this player to you as read.',
        params: z.object({ userId: z.uuid() }),
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await readConversation(request.user.userId, request.params.userId);
      return reply.status(204).send(null);
    }
  );
});
