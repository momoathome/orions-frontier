import { z } from 'zod';
import { authenticateAdmin } from '../../../middleware/auth.js';
import { withdrawAnnouncement } from '../../../services/announcements/index.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.delete(
    '/:id',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Delete an announcement',
        params: idParams,
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await withdrawAnnouncement(request.params.id);
      return reply.status(204).send(null);
    }
  );
});
