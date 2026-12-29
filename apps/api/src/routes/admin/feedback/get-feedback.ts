import { z } from 'zod';
import { AdminFeedbackPageSchema, FeedbackStateSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../middleware/auth.js';
import { getFeedback } from '../../../services/admin/index.js';
import { defineRoute, errorResponses, pageQuery } from '../../../lib/route.js';

const QuerySchema = pageQuery.extend({
  state: FeedbackStateSchema.optional(),
  playerId: z.uuid().optional(),
});

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'List feedback',
        description: 'Newest first, of all players or of one.',
        querystring: QuerySchema,
        response: { 200: AdminFeedbackPageSchema, ...errorResponses },
      },
    },
    async (request) => getFeedback(request.query)
  );
});
