import { z } from 'zod';
import { authenticate } from '../../../../middleware/auth.js';
import { createAsteroidAssignment } from '../../../../services/mining/index.js';
import { publishUserEvent } from '../../../../lib/realtime.js';
import { defineRoute, idParams, shipAmount, errorResponses } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Assign miners to an asteroid',
        params: idParams,
        body: z.object({
          stationId: z.uuid(),
          spacecraftKey: z.string().min(1),
          assignedAmount: shipAmount.default(1),
          warp: z.boolean().default(false),
        }),
        response: { 201: z.object({ assignmentId: z.string() }), ...errorResponses },
      },
    },
    async (request, reply) => {
      const { id } = await createAsteroidAssignment({
        userId: request.user.userId,
        asteroidId: request.params.id,
        ...request.body,
      });

      publishUserEvent(request.user.userId, 'mining_tick_completed', {});

      return reply.status(201).send({ assignmentId: id });
    }
  );
});
