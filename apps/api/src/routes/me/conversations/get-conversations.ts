import { ConversationListSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { listConversations } from '../../../services/messages/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'List private conversations',
        description: 'Newest first, with unread counts; players you block are left out.',
        response: { 200: ConversationListSchema, ...errorResponses },
      },
    },
    async (request) => listConversations(request.user.userId)
  );
});
