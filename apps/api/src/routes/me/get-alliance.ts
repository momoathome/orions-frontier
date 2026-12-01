import { MyAllianceSchema } from '@orions-frontier/shared';
import { authenticate } from '../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../lib/route.js';
import { getMyAlliance } from '../../services/alliance/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/alliance',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Get my alliance',
        description: 'Membership, rank, open requests and join cooldown.',
        response: { 200: MyAllianceSchema, ...errorResponses },
      },
    },
    async (request) => getMyAlliance(request.user.userId)
  );
});
