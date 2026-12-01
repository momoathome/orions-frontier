import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { removeQueuedStationJob } from '../../../services/station/index.js';
import { defineRoute, stationParams, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.delete(
    '/queue/:jobId',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Remove a queued upgrade',
        description: 'Refunds as far as storage allows.',
        params: stationParams.extend({ jobId: z.uuid() }),
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      const { stationId, jobId } = request.params;
      await removeQueuedStationJob(stationId, request.user.userId, jobId);
      return reply.status(204).send(null);
    }
  );
});
