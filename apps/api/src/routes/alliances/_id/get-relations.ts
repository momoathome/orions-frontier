import { AllianceRelationSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { listDiplomacy } from '../../../services/combat/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/relations',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'List alliance diplomacy',
        description:
          'Active pacts, NAPs and wars with the war score; proposals only for members of the two alliances.',
        params: idParams,
        response: { 200: z.array(AllianceRelationSchema), ...errorResponses },
      },
    },
    async (request) => listDiplomacy(request.user.userId, request.params.id)
  );
});
