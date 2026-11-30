import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { recordLogbookEvents } from '../../../services/logbook/index.js';
import { cancelResearch, creditStationResources } from '../../../services/station/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.delete(
    '/:technologyKey',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Cancel running research',
        description: 'Refunds as far as storage allows.',
        params: z.object({ technologyKey: z.string().min(1).max(64) }),
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      const dropped = await cancelResearch(
        request.user.userId,
        request.params.technologyKey,
        creditStationResources
      );
      await recordLogbookEvents(dropped);
      return reply.status(204).send(null);
    }
  );
});
