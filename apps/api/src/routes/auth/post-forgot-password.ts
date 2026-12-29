import { ForgotPasswordRequestSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { sendResetMail } from '../../lib/reset-mail.js';
import { AUTH_RATE_LIMIT, defineRoute, errorResponses } from '../../lib/route.js';
import { findResettableUser } from '../../services/auth/index.js';

export default defineRoute(async (app) => {
  // Per address on top of the per-IP limit, so nobody can flood a player's inbox.
  const perEmail = app.createRateLimit({
    max: 3,
    timeWindow: '1 hour',
    keyGenerator: (request) => ForgotPasswordRequestSchema.parse(request.body).email,
  });
  app.post(
    '/forgot-password',
    {
      schema: {
        summary: 'Mail a password reset link; answers the same for unknown emails',
        body: ForgotPasswordRequestSchema,
        response: { 204: z.null(), ...errorResponses },
      },
      config: { rateLimit: AUTH_RATE_LIMIT },
    },
    async (request, reply) => {
      const limit = await perEmail(request);
      const user = await findResettableUser(request.body.email);
      if (user && !(!limit.isAllowed && limit.isExceeded)) {
        // Not awaited: the response time must not tell whether the account exists.
        void sendResetMail(app, user).catch(() => {
          // The error of the mail server can name the address, so only the fact is logged.
          request.log.error('Password reset mail failed');
        });
      }
      return reply.status(204).send(null);
    }
  );
});
