import { StationNameSchema, WorldMissionSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../../middleware/auth.js';
import { startColonization } from '../../../../services/missions/index.js';
import { defineRoute, stationParams, errorResponses } from '../../../../lib/route.js';

// The service checks keys, minimum and hold; this only bounds the shape.
const BodySchema = z.object({
  slotId: z.uuid(),
  cargo: z.record(z.string(), z.number().int().min(0).max(1_000_000)),
  name: StationNameSchema,
  warp: z.boolean().default(false),
});

export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Found a colony',
        params: stationParams,
        body: BodySchema,
        response: { 201: WorldMissionSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const { stationId } = request.params;
      const mission = await startColonization({
        userId: request.user.userId,
        stationId,
        ...request.body,
      });
      return reply.status(201).send(mission);
    }
  );
});
