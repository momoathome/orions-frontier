import { MyAllianceSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { disbandAlliance } from '../../../services/alliance/index.js';

export default defineRoute(async (app) => {
  app.delete(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Disband an alliance',
        description: 'Founder only. Members may join another alliance at once.',
        params: idParams,
        response: { 200: MyAllianceSchema, ...errorResponses },
      },
    },
    async (request) => disbandAlliance(request.user.userId, request.params.id)
  );
});
