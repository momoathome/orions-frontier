import { GarrisonSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../../middleware/auth.js';
import { startSupport } from '../../../../services/combat/index.js';
import { defineRoute, shipAmount, stationParams, errorResponses } from '../../../../lib/route.js';

const BodySchema = z.object({
  targetStationId: z.uuid(),
  fleet: z.record(z.string().min(1), shipAmount),
  warp: z.boolean().default(false),
});

export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Send a fleet to defend another own or an ally’s station',
        description:
          'Fighters and bombers fly to another own or an alliance member’s station and defend it until recalled. Returns the user’s garrisons.',
        params: stationParams,
        body: BodySchema,
        response: { 201: z.array(GarrisonSchema), ...errorResponses },
      },
    },
    async (request, reply) => {
      const garrisons = await startSupport({
        userId: request.user.userId,
        stationId: request.params.stationId,
        ...request.body,
      });
      return reply.status(201).send(garrisons);
    }
  );
});
