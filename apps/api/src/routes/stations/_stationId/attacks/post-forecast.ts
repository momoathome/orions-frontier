import { AttackForecastSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../../middleware/auth.js';
import { getAttackForecast } from '../../../../services/combat/index.js';
import { defineRoute, shipAmount, stationParams, errorResponses } from '../../../../lib/route.js';

const BodySchema = z.object({
  targetStationId: z.uuid(),
  fleet: z.record(z.string().min(1), shipAmount),
});

export default defineRoute(async (app) => {
  app.post(
    '/forecast',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Forecast an attack',
        description: 'Win chance and loot range for a planned attack.',
        params: stationParams,
        body: BodySchema,
        response: { 200: AttackForecastSchema, ...errorResponses },
      },
    },
    async (request) =>
      getAttackForecast({
        userId: request.user.userId,
        stationId: request.params.stationId,
        ...request.body,
      })
  );
});
