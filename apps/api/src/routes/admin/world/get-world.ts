import { AdminWorldSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../middleware/auth.js';
import { getWorld } from '../../../services/admin/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Get the figures of the world',
        description: 'At most five minutes old.',
        response: { 200: AdminWorldSchema, ...errorResponses },
      },
    },
    async () => getWorld()
  );
});
