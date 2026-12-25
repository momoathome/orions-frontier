import { PushEndpointRequestSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { authenticate } from '../../../middleware/auth.js';
import { sendTest } from '../../../services/notifications/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/test',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Send a test notification to this browser',
        body: PushEndpointRequestSchema,
        response: { 200: z.object({ sent: z.boolean() }), ...errorResponses },
      },
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (request) => ({
      sent: await sendTest(request.user.userId, request.body.endpoint),
    })
  );
});
