import { AlliancePostSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { defineRoute, errorResponses, idParams } from '../../../lib/route.js';
import { getAllianceBoard } from '../../../services/alliance/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/posts',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Read the alliance board',
        description: 'Members only, newest first; 404 for anyone else.',
        params: idParams,
        response: { 200: z.array(AlliancePostSchema), ...errorResponses },
      },
    },
    async (request) => getAllianceBoard(request.user.userId, request.params.id)
  );
});
