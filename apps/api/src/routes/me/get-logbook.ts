import { z } from 'zod';
import { LogbookEntrySchema } from '@orions-frontier/shared';
import { authenticateRead } from '../../middleware/auth.js';
import { defineRoute, pageQuery, errorResponses } from '../../lib/route.js';
import { getLogbook } from '../../services/logbook/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/logbook',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'List logbook entries',
        description:
          'Newest first, one page at a time. API tokens see that a circular or an offer of a pact came, not what it says.',
        querystring: pageQuery,
        response: { 200: z.array(LogbookEntrySchema), ...errorResponses },
      },
    },
    async (request) => getLogbook(request.user.userId, request.query, request.viaApiToken)
  );
});
