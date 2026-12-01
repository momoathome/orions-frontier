import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { startResearch } from '../../../services/station/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/:technologyKey',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Order research',
        description:
          'Pays the next level from `stationId` and starts it, or queues it while all research slots are busy.',
        params: z.object({ technologyKey: z.string().min(1).max(64) }),
        body: z.object({ stationId: z.uuid() }),
        response: { 202: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await startResearch(
        request.user.userId,
        request.body.stationId,
        request.params.technologyKey,
        undefined,
        true
      );
      return reply.status(202).send(null);
    }
  );
});
