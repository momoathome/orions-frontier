import { AllianceProfileSchema, AllianceRoleSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { setAllianceRole } from '../../../services/alliance/index.js';

export default defineRoute(async (app) => {
  app.patch(
    '/members/:userId',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Change a member rank',
        description:
          'Founder only; role founder hands the founder role over and makes you officer.',
        params: idParams.extend({ userId: z.uuid() }),
        body: z.object({ role: AllianceRoleSchema }),
        response: { 200: AllianceProfileSchema, ...errorResponses },
      },
    },
    async (request) =>
      setAllianceRole(
        request.user.userId,
        request.params.id,
        request.params.userId,
        request.body.role
      )
  );
});
