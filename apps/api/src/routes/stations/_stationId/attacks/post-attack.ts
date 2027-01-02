import { BombTargetSchema, CombatReportSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../../middleware/auth.js';
import { startAttack } from '../../../../services/combat/index.js';
import { defineRoute, shipAmount, stationParams, errorResponses } from '../../../../lib/route.js';

const BodySchema = z.object({
  targetStationId: z.uuid(),
  fleet: z.record(z.string().min(1), shipAmount),
  bombTarget: BombTargetSchema.optional().describe(
    'What the bombers aim at, `station_defense` if left out. Refused for a fleet without bombers.'
  ),
  warp: z.boolean().default(false),
});

export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Launch an attack',
        params: stationParams,
        body: BodySchema,
        response: { 201: CombatReportSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const { stationId } = request.params;
      const report = await startAttack({
        userId: request.user.userId,
        stationId,
        ...request.body,
      });
      return reply.status(201).send(report);
    }
  );
});
