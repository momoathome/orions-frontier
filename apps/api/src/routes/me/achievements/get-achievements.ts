import { AchievementStateSchema } from '@orions-frontier/shared';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { authenticateRead } from '../../../middleware/auth.js';
import { getAchievements } from '../../../services/achievements/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'Own progress towards achievements and the unlocked ones',
        response: { 200: AchievementStateSchema, ...errorResponses },
      },
    },
    async (request) => getAchievements(request.user.userId)
  );
});
