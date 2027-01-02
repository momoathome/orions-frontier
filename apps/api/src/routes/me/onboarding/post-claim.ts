import { ClaimOnboardingMissionSchema, OnboardingStateSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../middleware/auth.js';
import { claimOnboardingMission } from '../../../services/onboarding/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/claims',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Claim a beginner mission',
        description:
          'Books the reward of the current, completed mission to the oldest station. Rejections carry `reason`: `not_current`, `not_done`, `already_claimed`, `storage_full`, `dock_full`, `hangar_full` or `no_station`.',
        body: ClaimOnboardingMissionSchema,
        response: { 200: OnboardingStateSchema.nullable(), ...errorResponses },
      },
    },
    async (request) => claimOnboardingMission(request.user.userId, request.body.missionKey)
  );
});
