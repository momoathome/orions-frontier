import { AnnouncementRequestSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateAdmin } from '../../../middleware/auth.js';
import { changeAnnouncement } from '../../../services/announcements/index.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.put(
    '/:id',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Change an announcement',
        params: idParams,
        body: AnnouncementRequestSchema,
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await changeAnnouncement(request.params.id, request.body);
      return reply.status(204).send(null);
    }
  );
});
