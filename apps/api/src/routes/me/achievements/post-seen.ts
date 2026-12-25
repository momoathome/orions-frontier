import { AchievementsSeenRequestSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { defineRoute, errorResponses } from '../../../lib/route.js';
import { authenticate } from '../../../middleware/auth.js';
import { markAchievementsSeen } from '../../../services/achievements/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/seen',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Mark unlocked achievements as shown to the player',
        body: AchievementsSeenRequestSchema,
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await markAchievementsSeen(request.user.userId, request.body.unlocks);
      return reply.status(204).send(null);
    }
  );
});
