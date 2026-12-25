import { PushSubscriptionRequestSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { authenticate } from '../../../middleware/auth.js';
import { saveSubscription } from '../../../services/notifications/index.js';

export default defineRoute(async (app) => {
  app.put(
    '/subscription',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Register this browser for notifications or change what it gets',
        body: PushSubscriptionRequestSchema,
        response: { 204: z.null(), ...errorResponses },
      },
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      await saveSubscription(request.user, request.body);
      return reply.status(204).send(null);
    }
  );
});
