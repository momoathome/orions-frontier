import { AnnouncementRequestSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateAdmin } from '../../../middleware/auth.js';
import { announce } from '../../../services/announcements/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Tell all players something',
        body: AnnouncementRequestSchema,
        response: { 201: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await announce(request.body);
      return reply.status(201).send(null);
    }
  );
});
