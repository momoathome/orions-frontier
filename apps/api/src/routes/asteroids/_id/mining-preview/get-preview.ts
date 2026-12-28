import { MiningPreviewSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateRead } from '../../../../middleware/auth.js';
import { getMiningPreview } from '../../../../services/mining/index.js';
import { defineRoute, idParams, shipAmountQuery, errorResponses } from '../../../../lib/route.js';

const QuerySchema = z.object({
  stationId: z.uuid(),
  spacecraftKey: z.string().min(1),
  minerCount: shipAmountQuery.default(1),
  warp: z.stringbool().default(false),
});

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'Preview a mining assignment',
        description:
          'Flight, mining and delivery times for the given miners, with or without warp; reserve fields are null for unscanned asteroids.',
        params: idParams,
        querystring: QuerySchema,
        response: { 200: MiningPreviewSchema, ...errorResponses },
      },
    },
    async (request) =>
      getMiningPreview({
        userId: request.user.userId,
        asteroidId: request.params.id,
        ...request.query,
      })
  );
});
