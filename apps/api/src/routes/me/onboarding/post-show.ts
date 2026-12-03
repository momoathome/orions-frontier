import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { showOnboarding } from '../../../services/onboarding/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/show',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Show hidden beginner missions again',
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await showOnboarding(request.user.userId);
      return reply.status(204).send(null);
    }
  );
});
