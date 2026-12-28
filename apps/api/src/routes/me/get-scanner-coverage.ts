import { ScannerCircleSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticateRead } from '../../middleware/auth.js';
import { defineRoute, errorResponses } from '../../lib/route.js';
import { listScannerCircles } from '../../services/station/index.js';

export default defineRoute(async (app) => {
  app.get(
    '/scanner-coverage',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'List my scanner circles',
        description:
          'Scanner circles of the own stations and, through the alliance radar, of every member’s; the same list the server filters the map with.',
        response: { 200: z.array(ScannerCircleSchema), ...errorResponses },
      },
    },
    async (request) => listScannerCircles(request.user.userId)
  );
});
