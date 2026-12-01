import { AllianceRelationSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { endRelation } from '../../../services/alliance/index.js';
import { listDiplomacy } from '../../../services/combat/index.js';

export default defineRoute(async (app) => {
  app.delete(
    '/relations/:relationId',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'End a relation',
        description:
          'Founder or officer of either side. Ends a pact, NAP or war (48 hours after the declaration), or withdraws or declines a proposal.',
        params: idParams.extend({ relationId: z.uuid() }),
        response: { 200: z.array(AllianceRelationSchema), ...errorResponses },
      },
    },
    async (request) => {
      const { userId } = request.user;
      await endRelation(userId, request.params.id, request.params.relationId);
      return listDiplomacy(userId, request.params.id);
    }
  );
});
