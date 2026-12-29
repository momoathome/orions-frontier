import { ForgotPasswordRequestSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { errorCode } from '../../lib/error-code.js';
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
        void sendResetMail(app, user).catch((error: unknown) => {
          // The rest of the mail server's error can name the address.
          request.log.error({ code: errorCode(error) }, 'Password reset mail failed');
        });
      }
      return reply.status(204).send(null);
    }
  );
});
