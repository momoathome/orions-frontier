import { AllianceRelationKindSchema, AllianceRelationSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { proposeRelation } from '../../../services/alliance/index.js';
import { listDiplomacy } from '../../../services/combat/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/relations',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Propose a pact or declare war',
        description:
          'Founder or officer. Alliance pact (at most 3) and NAP wait for the other side; war starts at once.',
        params: idParams,
        body: z.object({ targetAllianceId: z.uuid(), kind: AllianceRelationKindSchema }),
        response: { 201: z.array(AllianceRelationSchema), ...errorResponses },
      },
    },
    async (request, reply) => {
      const { userId } = request.user;
      await proposeRelation(userId, request.params.id, request.body);
      return reply.status(201).send(await listDiplomacy(userId, request.params.id));
    }
  );
});
