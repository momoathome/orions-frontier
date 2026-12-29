import { AppError, ErrorCode, VisitRequestSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { defineRoute, errorResponses } from '../../lib/route.js';
import { countVisit, isCrawler } from '../../services/admin/index.js';

export default defineRoute(async (app) => {
  const perAddress = app.createRateLimit({ max: 20, timeWindow: '1 hour' });
  app.post(
    '/',
    {
      schema: {
        summary: 'Count a visit of a public page',
        description:
          'Adds one to the visits of that page today and stores nothing about the sender.',
        body: VisitRequestSchema,
        response: { 204: z.null(), ...errorResponses },
      },
      bodyLimit: 1_024,
    },
    async (request, reply) => {
      if (!isCrawler(request.headers['user-agent'])) {
        const limit = await perAddress(request);
        if (!limit.isAllowed && limit.isExceeded) {
          reply.header('retry-after', limit.ttlInSeconds);
          throw new AppError(ErrorCode.RATE_LIMITED, 'Too many visits from this address');
        }
        await countVisit(request.body);
      }
      return reply.status(204).send(null);
    }
  );
});
