import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { recordLogbookEvents } from '../../../services/logbook/index.js';
import { removeQueuedResearch, creditStationResources } from '../../../services/station/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.delete(
    '/queue/:jobId',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Remove queued research',
        description: 'Refunds as far as storage allows.',
        params: z.object({ jobId: z.uuid() }),
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      const dropped = await removeQueuedResearch(
        request.user.userId,
        request.params.jobId,
        creditStationResources
      );
      await recordLogbookEvents(dropped);
      return reply.status(204).send(null);
    }
  );
});
