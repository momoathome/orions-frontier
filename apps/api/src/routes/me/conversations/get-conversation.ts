import { ConversationSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { getConversation } from '../../../services/messages/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/:userId',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Read a private conversation',
        description:
          'Your messages with one player, newest first. `before` pages to older ones. Does not mark them read.',
        params: z.object({ userId: z.uuid() }),
        querystring: z.object({ before: z.iso.datetime().optional() }),
        response: { 200: ConversationSchema, ...errorResponses },
      },
    },
    async (request) =>
      getConversation(
        request.user.userId,
        request.params.userId,
        request.query.before ? new Date(request.query.before) : undefined
      )
  );
});
