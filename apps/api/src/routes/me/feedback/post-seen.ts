import { z } from 'zod';
import { AnswersSeenRequestSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { markAnswersSeen } from '../../../services/feedback/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/seen',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Mark answers to your feedback as read',
        body: AnswersSeenRequestSchema,
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await markAnswersSeen(request.user.userId, new Date(request.body.until));
      return reply.status(204).send(null);
    }
  );
});
