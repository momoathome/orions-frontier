import { ResourceKeySchema, TransportRouteSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../../middleware/auth.js';
import { createTransportRoute } from '../../../../services/transport/index.js';
import { defineRoute, shipAmount, stationParams, errorResponses } from '../../../../lib/route.js';

const BodySchema = z.object({
  targetStationId: z.uuid(),
  spacecraftKey: z.string().min(1),
  amount: shipAmount,
  resourceKey: ResourceKeySchema,
  keepAmount: z.number().int().min(0).max(2_147_483_647).default(0),
});

export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Start a transport route',
        description:
          'Freighters shuttle one resource to another of the user’s stations until the route is ended. Returns the user’s routes.',
        params: stationParams,
        body: BodySchema,
        response: { 201: z.array(TransportRouteSchema), ...errorResponses },
      },
    },
    async (request, reply) => {
      const routes = await createTransportRoute({
        userId: request.user.userId,
        stationId: request.params.stationId,
        ...request.body,
      });
      return reply.status(201).send(routes);
    }
  );
});
