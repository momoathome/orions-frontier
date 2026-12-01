import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { hideOnboarding } from '../../../services/onboarding/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/hide',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Hide beginner missions',
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await hideOnboarding(request.user.userId);
      return reply.status(204).send(null);
    }
  );
});
