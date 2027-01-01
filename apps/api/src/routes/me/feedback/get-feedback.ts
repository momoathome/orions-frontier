import { z } from 'zod';
import { SentFeedbackSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { getSentFeedback } from '../../../services/feedback/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'List your feedback',
        description: 'Your last messages to the operator with the answers, the newest event first.',
        response: { 200: z.array(SentFeedbackSchema), ...errorResponses },
      },
    },
    async (request) => getSentFeedback(request.user.userId)
  );
});
