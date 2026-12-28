import { AllianceProfileSchema } from '@orions-frontier/shared';
import { authenticateRead } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { getAlliance } from '../../../services/alliance/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'Get an alliance profile',
        description: 'Public profile with members by rank.',
        params: idParams,
        response: { 200: AllianceProfileSchema, ...errorResponses },
      },
    },
    async (request) => getAlliance(request.params.id)
  );
});
