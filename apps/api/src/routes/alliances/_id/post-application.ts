import { MyAllianceSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { applyToAlliance } from '../../../services/alliance/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/applications',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Apply to an alliance',
        description: 'Open for 7 days; a founder or officer accepts or declines.',
        params: idParams,
        body: z.object({ message: z.string().max(1000).default('') }),
        response: { 201: MyAllianceSchema, ...errorResponses },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(await applyToAlliance(request.user.userId, request.params.id, request.body.message))
  );
});
