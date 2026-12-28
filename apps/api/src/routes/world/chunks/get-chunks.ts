import { WorldChunkResponseSchema } from '@orions-frontier/shared';
import { authenticateRead } from '../../../middleware/auth.js';
import {
  getUserRevealedAsteroidIds,
  type VisibilityProjectionStats,
} from '../../../services/map/index.js';
import { getResearchModifiers } from '../../../services/research/index.js';
import { getUserScannerCoverages } from '../../../services/station/index.js';
import {
  getVisibleChunkAsteroids,
  getVisibleChunkStations,
  parseChunkRange,
} from '../../../services/world/index.js';
import { defineRoute, chunkRangeQuery, errorResponses } from '../../../lib/route.js';

/** Maximum allowed chunk range per axis to prevent oversized queries */
const MAX_CHUNK_RANGE = 20;

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'Get world chunks',
        description:
          'Asteroids and stations in a chunk rectangle (inclusive). Everything is listed; scanner circles decide the detail level. Debris only inside scanner coverage.',
        querystring: chunkRangeQuery,
        response: { 200: WorldChunkResponseSchema, ...errorResponses },
      },
    },
    async (request) => {
      const range = parseChunkRange(request.query, MAX_CHUNK_RANGE);
      const { minChunkX, maxChunkX, minChunkY, maxChunkY } = range;
      const scannerBypass = request.user.role === 'admin' && request.query.scannerBypass === 'true';

      const [coverages, revealedIds, modifiers] = await Promise.all([
        scannerBypass ? [] : getUserScannerCoverages(request.user.userId),
        scannerBypass ? new Set<string>() : getUserRevealedAsteroidIds(request.user.userId),
        getResearchModifiers(request.user.userId),
      ]);
      const stats: VisibilityProjectionStats = {};
      const [asteroids, stations] = await Promise.all([
        getVisibleChunkAsteroids(
          { minChunkX, maxChunkX, minChunkY, maxChunkY },
          coverages,
          modifiers.visibleResources,
          stats,
          scannerBypass,
          revealedIds
        ),
        getVisibleChunkStations(range, request.user.userId, coverages, stats, scannerBypass),
      ]);
      request.log.debug(
        {
          scannerBypass,
          scannerCoverages: coverages.length,
          ...stats,
          visibleAsteroids: asteroids.length,
          visibleStations: stations.length,
        },
        'Projected scanner-visible world chunks'
      );

      return { asteroids, stations };
    }
  );
});
