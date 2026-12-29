import { z } from 'zod';
import { authenticateAdmin } from '../../../middleware/auth.js';
import { setFeedbackDone } from '../../../services/admin/index.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.put(
    '/:id',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Mark feedback as done or open',
        params: idParams,
        body: z.object({ done: z.boolean() }),
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await setFeedbackDone(request.params.id, request.body.done);
      return reply.status(204).send(null);
    }
  );
});
