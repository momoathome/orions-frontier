import { AdminFreeSlotSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateAdmin } from '../../../../../middleware/auth.js';
import { listSlotsForBots } from '../../../../../services/admin/index.js';
import { defineRoute, errorResponses } from '../../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'List every free slot, for a bot the admin places',
        response: { 200: z.array(AdminFreeSlotSchema), ...errorResponses },
      },
    },
    async () => listSlotsForBots()
  );
});
