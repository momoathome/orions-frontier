import { z } from 'zod';
import { LogbookEntrySchema } from '@orions-frontier/shared';
import { authenticate } from '../../middleware/auth.js';
import { defineRoute, pageQuery, errorResponses } from '../../lib/route.js';
import { getLogbook } from '../../services/logbook/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/logbook',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'List logbook entries',
        description: 'Newest first, one page at a time.',
        querystring: pageQuery,
        response: { 200: z.array(LogbookEntrySchema), ...errorResponses },
      },
    },
    async (request) => getLogbook(request.user.userId, request.query)
  );
});
