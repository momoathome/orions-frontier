import { OnboardingStateSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../middleware/auth.js';
import { getOnboarding } from '../../../services/onboarding/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Get beginner missions',
        description: 'Progress derived from the game state; null for bots and hidden missions.',
        response: { 200: OnboardingStateSchema.nullable(), ...errorResponses },
      },
    },
    async (request) => getOnboarding(request.user.userId)
  );
});
