import { AllianceRelationSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { acceptRelation } from '../../../services/alliance/index.js';
import { listDiplomacy } from '../../../services/combat/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/relations/:relationId/accept',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Accept a pact proposal',
        description: 'Founder or officer of the alliance the proposal went to.',
        params: idParams.extend({ relationId: z.uuid() }),
        response: { 200: z.array(AllianceRelationSchema), ...errorResponses },
      },
    },
    async (request) => {
      const { userId } = request.user;
      await acceptRelation(userId, request.params.id, request.params.relationId);
      return listDiplomacy(userId, request.params.id);
    }
  );
});
