import { AdminBotArrivalsSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../../../middleware/auth.js';
import { getBotArrivals } from '../../../../../services/admin/index.js';
import { defineRoute, errorResponses } from '../../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Show how new bots arrive, and who has few of them in reach',
        response: { 200: AdminBotArrivalsSchema, ...errorResponses },
      },
    },
    async () => getBotArrivals()
  );
});
