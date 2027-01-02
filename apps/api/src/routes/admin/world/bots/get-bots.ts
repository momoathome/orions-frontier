import {
  AdminBotGoalSchema,
  AdminBotPageSchema,
  BotProfileSchema,
  BotStrengthSchema,
} from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { getBots } from '../../../../services/admin/index.js';
import { defineRoute, errorResponses, pageQuery } from '../../../../lib/route.js';

const QuerySchema = pageQuery.extend({
  profile: BotProfileSchema.optional(),
  strength: BotStrengthSchema.optional(),
  goal: AdminBotGoalSchema.optional().describe('Of the home station.'),
});

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'List bots',
        description: 'Most blocked first, then the longest without progress.',
        querystring: QuerySchema,
        response: { 200: AdminBotPageSchema, ...errorResponses },
      },
    },
    async ({ query: { limit, offset, ...filter } }) => getBots(filter, { limit, offset })
  );
});
