import { AdminAddBotsRequestSchema, AdminAddedBotsSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { addBots } from '../../../../services/admin/index.js';
import { defineRoute, errorResponses } from '../../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Add bots at once',
        description: 'Fewer than asked for if the limit is reached or no free slot is left.',
        body: AdminAddBotsRequestSchema,
        response: { 201: AdminAddedBotsSchema, ...errorResponses },
      },
    },
    async (request, reply) =>
      reply.status(201).send({ added: await addBots(request.user.userId, request.body) })
  );
});
