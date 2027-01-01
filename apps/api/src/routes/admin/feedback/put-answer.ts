import { FEEDBACK } from '@orions-frontier/game-config';
import { z } from 'zod';
import { authenticateAdmin } from '../../../middleware/auth.js';
import { answerFeedback } from '../../../services/feedback/index.js';
import { defineRoute, errorResponses, idParams, writtenText } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.put(
    '/:id/answer',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Answer feedback in the game',
        description: 'Marks it done; another answer replaces the one before.',
        params: idParams,
        body: z.object({ answer: writtenText(FEEDBACK.BODY_MAX) }),
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await answerFeedback(request.params.id, request.body.answer);
      return reply.status(204).send(null);
    }
  );
});
