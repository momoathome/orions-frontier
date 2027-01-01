import { AdminAnnouncementSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateAdmin } from '../../../middleware/auth.js';
import { getAllAnnouncements } from '../../../services/announcements/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'List announcements',
        response: { 200: z.array(AdminAnnouncementSchema), ...errorResponses },
      },
    },
    async () => getAllAnnouncements()
  );
});
