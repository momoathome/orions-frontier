import { MyAllianceSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../lib/route.js';
import { createAlliance } from '../../services/alliance/index.js';

const CreateAllianceSchema = z.object({
  tag: z.string().max(16),
  name: z.string().max(64),
  description: z.string().max(4000).optional(),
});

export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Found an alliance',
        description:
          'The player becomes founder. Fails for members, within 24h after leaving, or when tag or name is taken.',
        body: CreateAllianceSchema,
        response: { 201: MyAllianceSchema, ...errorResponses },
      },
    },
    async (request, reply) =>
      reply.status(201).send(await createAlliance(request.user.userId, request.body))
  );
});
