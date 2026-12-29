import { AwayReportSchema } from '@orions-frontier/shared';
import { authenticate } from '../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../lib/route.js';
import { getAwayReport } from '../../services/absence/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/away-report',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Get the report of my latest absence',
        description:
          'An absence is at least 30 minutes without a request of the game. Null without one, or if nothing happened.',
        response: { 200: AwayReportSchema.nullable(), ...errorResponses },
      },
    },
    async (request) => getAwayReport(request.user.userId)
  );
});
