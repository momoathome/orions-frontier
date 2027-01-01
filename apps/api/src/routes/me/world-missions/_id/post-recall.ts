import { WorldMissionSchema } from '@orions-frontier/shared';
import { authenticate } from '../../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../../lib/route.js';
import { recallColonization } from '../../../../services/missions/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/recall',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Recall a colony ship',
        description:
          'Owner only, while it is under way. Ship and cargo fly back to the origin station for as long as they were out; the slot is free at once and warp fuel is not refunded.',
        params: idParams,
        response: { 200: WorldMissionSchema, ...errorResponses },
      },
    },
    async (request) => recallColonization(request.user.userId, request.params.id)
  );
});
