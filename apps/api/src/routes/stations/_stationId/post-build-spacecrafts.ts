import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { buildSpacecrafts } from '../../../services/station/index.js';
import { defineRoute, shipAmount, stationParams, errorResponses } from '../../../lib/route.js';

const BodySchema = z.object({
  orders: z.array(z.object({ spacecraftKey: z.string().min(1), amount: shipAmount })).min(1),
});

export default defineRoute(async (app) => {
  app.post(
    '/spacecrafts/build',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Build spacecraft',
        description: 'Enqueues spacecraft build orders.',
        params: stationParams,
        body: BodySchema,
        response: { 202: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      const { stationId } = request.params;

      await buildSpacecrafts(stationId, request.user.userId, request.body.orders);

      return reply.status(202).send(null);
    }
  );
});
