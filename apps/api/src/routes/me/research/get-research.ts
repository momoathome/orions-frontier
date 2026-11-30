import { ResearchStateSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../middleware/auth.js';
import { getResearchState } from '../../../services/station/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Get research state',
        description: 'Account-wide levels, running and queued research, and blockers.',
        response: { 200: ResearchStateSchema, ...errorResponses },
      },
    },
    async (request) => getResearchState(request.user.userId)
  );
});
