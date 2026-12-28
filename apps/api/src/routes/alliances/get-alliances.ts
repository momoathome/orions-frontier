import { AllianceSummarySchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateRead } from '../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../lib/route.js';
import { listAlliances } from '../../services/alliance/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'List alliances',
        description: 'Every alliance with its member count, by tag.',
        response: { 200: z.array(AllianceSummarySchema), ...errorResponses },
      },
    },
    async () => listAlliances()
  );
});
