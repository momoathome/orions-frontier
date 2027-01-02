import { RankingOwnersSchema, RankingSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateRead } from '../../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { getRanking } from '../../../services/ranking/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'Get the ranking',
        description:
          'Server-wide ranking by Influence, plus the own rank and the alliances by summed Influence. `owners` ranks players or bots among themselves.',
        querystring: z.object({
          limit: z.coerce.number().int().min(1).max(100).default(20),
          owners: RankingOwnersSchema.default('all'),
        }),
        response: { 200: RankingSchema, ...errorResponses },
      },
    },
    async (request) => getRanking(request.user.userId, request.query.limit, request.query.owners)
  );
});
