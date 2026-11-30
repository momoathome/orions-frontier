import { AlliancePostSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { createAlliancePost } from '../../../services/alliance/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/posts',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Write on the alliance board',
        description:
          'Any member. `circular` (founder or officer, once an hour) also sends it to every member as a logbook entry.',
        params: idParams,
        body: z.object({ body: z.string().max(4000), circular: z.boolean().default(false) }),
        response: { 201: z.array(AlliancePostSchema), ...errorResponses },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(await createAlliancePost(request.user.userId, request.params.id, request.body))
  );
});
