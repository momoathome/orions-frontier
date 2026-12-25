import { DeleteAccountRequestSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { AUTH_RATE_LIMIT, defineRoute, errorResponses } from '../../lib/route.js';
import { authenticate } from '../../middleware/auth.js';
import { deleteAccount } from '../../services/account/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/delete-account',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Delete the account and every station for good',
        body: DeleteAccountRequestSchema,
        response: { 204: z.null(), ...errorResponses },
      },
      config: { rateLimit: AUTH_RATE_LIMIT },
    },
    async (request, reply) => {
      await deleteAccount(request.user.userId, request.body.password);
      return reply.status(204).send(null);
    }
  );
});
