import { AdminBotSettingsSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateAdmin } from '../../../../../middleware/auth.js';
import { saveBotSettings } from '../../../../../services/admin/index.js';
import { defineRoute, errorResponses } from '../../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.put(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Change how new bots arrive',
        description: 'A new interval counts from now. Lower values remove no bot.',
        body: AdminBotSettingsSchema,
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await saveBotSettings(request.user.userId, request.body);
      return reply.status(204).send(null);
    }
  );
});
