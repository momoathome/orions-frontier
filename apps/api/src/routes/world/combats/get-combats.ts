import { z } from 'zod';
import { VisibleCombatSchema } from '@orions-frontier/shared';
import { authenticateRead } from '../../../middleware/auth.js';
import { getVisibleCombats } from '../../../services/combat/index.js';
import { parseChunkRange } from '../../../services/world/index.js';
import { defineRoute, chunkRangeQuery, errorResponses } from '../../../lib/route.js';
import { gameNow } from '../../../lib/game-execution-context.js';

/** As wide as the movements the map loads with it. */
const MAX_CHUNK_RANGE = 100;

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'Get visible combats',
        description:
          'Combats of the last two minutes: own and alliance ones as reports, foreign ones only as anonymous contacts inside own scanner range.',
        querystring: chunkRangeQuery,
        response: { 200: z.array(VisibleCombatSchema), ...errorResponses },
      },
    },
    (request) =>
      getVisibleCombats(
        parseChunkRange(request.query, MAX_CHUNK_RANGE),
        request.user.userId,
        gameNow(),
        request.user.role === 'admin' && request.query.scannerBypass === 'true'
      )
  );
});
