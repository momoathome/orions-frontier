import { z } from 'zod';
import { AnnouncementSchema } from '@orions-frontier/shared';
import { authenticateRead } from '../../middleware/auth.js';
import { getAnnouncements } from '../../services/announcements/index.js';
import { defineRoute, errorResponses } from '../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/announcements',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'List announcements',
        description: 'Running notices and the newest news of the operator, newest first.',
        response: { 200: z.array(AnnouncementSchema), ...errorResponses },
      },
    },
    async (request) => getAnnouncements(request.user.userId)
  );
});
