import { CreateApiTokenRequestSchema, CreatedApiTokenSchema } from '@orions-frontier/shared';
import { AUTH_RATE_LIMIT, defineRoute, errorResponses } from '../../../lib/route.js';
import { authenticate } from '../../../middleware/auth.js';
import { createApiToken } from '../../../services/auth/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Create an API token',
        description:
          'Read-only access for a tool, valid for a year, at most 5 per account. Only this answer contains the token.',
        body: CreateApiTokenRequestSchema,
        response: { 201: CreatedApiTokenSchema, ...errorResponses },
      },
      config: { rateLimit: AUTH_RATE_LIMIT },
    },
    async (request, reply) =>
      reply.status(201).send(await createApiToken(request.user.userId, request.body))
  );
});
