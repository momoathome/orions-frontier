import { MyAllianceSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { removeAllianceMember } from '../../../services/alliance/index.js';

export default defineRoute(async (app) => {
  app.delete(
    '/members/:userId',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Leave or remove a member',
        description:
          'Your own id leaves; another id kicks (founder or officer, never a higher or equal rank). Starts a 24h join cooldown.',
        params: idParams.extend({ userId: z.uuid() }),
        response: { 200: MyAllianceSchema, ...errorResponses },
      },
    },
    async (request) =>
      removeAllianceMember(request.user.userId, request.params.id, request.params.userId)
  );
});
