import { WorldMissionSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../../middleware/auth.js';
import { startExpedition } from '../../../../services/missions/index.js';
import { defineRoute, stationParams, errorResponses } from '../../../../lib/route.js';

// Far beyond any world; larger values would overflow the integer sector columns.
const sectorCoord = z.number().int().min(-1_000_000).max(1_000_000);
const BodySchema = z.object({
  sectorX: sectorCoord,
  sectorY: sectorCoord,
  warp: z.boolean().default(false),
});

export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Send an expedition',
        params: stationParams,
        body: BodySchema,
        response: { 201: WorldMissionSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const { stationId } = request.params;
      const mission = await startExpedition({
        userId: request.user.userId,
        stationId,
        ...request.body,
      });
      return reply.status(201).send(mission);
    }
  );
});
