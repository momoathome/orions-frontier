import { ClientErrorRequestSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { defineRoute, errorResponses } from '../../lib/route.js';

// known-limit: errors only reach the rotating log and nobody is alerted; add a table or a service
// like GlitchTip once reading the log is not enough.
export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      schema: {
        summary: 'Log an unexpected browser error',
        body: ClientErrorRequestSchema,
        response: { 204: z.null(), ...errorResponses },
      },
      // Open, since the landing page can fail too: small bodies, few per address.
      bodyLimit: 16_384,
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const userAgent = request.headers['user-agent']?.slice(0, 200);
      request.log.error({ clientError: { ...request.body, userAgent } }, 'Client error');
      return reply.status(204).send(null);
    }
  );
});
