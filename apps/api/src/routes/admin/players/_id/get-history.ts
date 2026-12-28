import { z } from 'zod';
import { AdminHistoryEntrySchema, LogbookEntryTypeSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { getPlayerHistory } from '../../../../services/admin/index.js';
import { defineRoute, errorResponses, idParams, pageQuery } from '../../../../lib/route.js';

const QuerySchema = pageQuery.extend({ type: LogbookEntryTypeSchema.optional() });

export default defineRoute(async (app) => {
  app.get(
    '/history',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'List logbook and combats',
        description: 'Newest first. Circulars and offers of pacts come without their content.',
        params: idParams,
        querystring: QuerySchema,
        response: { 200: z.array(AdminHistoryEntrySchema), ...errorResponses },
      },
    },
    async (request) => getPlayerHistory(request.params.id, request.query)
  );
});
