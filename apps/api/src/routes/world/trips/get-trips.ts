import { z } from 'zod';
import { VisibleWorldMovementSchema } from '@orions-frontier/shared';
import { authenticateRead } from '../../../middleware/auth.js';
import { getVisibleWorldMovements, parseChunkRange } from '../../../services/world/index.js';
import { defineRoute, chunkRangeQuery, errorResponses } from '../../../lib/route.js';
import { gameNow } from '../../../lib/game-execution-context.js';

// At the minimum map zoom a desktop viewport spans considerably more than the
// 20 chunks used by static chunk batches. Active trips are already fetched as
// one small world projection, so a wider viewport does not multiply DB work.
const MAX_CHUNK_RANGE = 100;

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'Get visible movements',
        description:
          'Own trips in full; foreign ones only as radar contacts inside own scanner range.',
        querystring: chunkRangeQuery,
        response: { 200: z.array(VisibleWorldMovementSchema), ...errorResponses },
      },
    },
    async (request) => {
      const scannerBypass = request.user.role === 'admin' && request.query.scannerBypass === 'true';
      const movements = await getVisibleWorldMovements(
        parseChunkRange(request.query, MAX_CHUNK_RANGE),
        request.user.userId,
        gameNow(),
        scannerBypass
      );
      request.log.debug(
        {
          scannerBypass,
          ownTrips: movements.filter(({ kind }) => kind === 'own_trip').length,
          radarContacts: movements.filter(({ kind }) => kind === 'radar_contact').length,
        },
        'Projected scanner-visible world movements'
      );
      return movements;
    }
  );
});
