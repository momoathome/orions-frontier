import { ForgotPasswordRequestSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { appUrl, sendMail } from '../../lib/mail.js';
import { AUTH_RATE_LIMIT, defineRoute, errorResponses } from '../../lib/route.js';
import { findResettableUser } from '../../services/auth/index.js';

const LINK_LIFETIME = '30m';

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
        const token = app.jwt.sign(
          { userId: user.id, role: user.role, tokenVersion: user.tokenVersion },
          { key: app.resetTokenKey, expiresIn: LINK_LIFETIME }
        );
        // Not awaited: the response time must not tell whether the account exists.
        void sendMail({
          to: user.email,
          subject: "Reset your Orion's Frontier password",
          // Behind #, so the token never reaches a server log.
          text: [
            `Hello ${user.username},`,
            'open this link to choose a new password. It works once and for 30 minutes:',
            `${appUrl()}/reset-password#${token}`,
            'If you did not ask for this, ignore this mail; your password stays as it is.',
          ].join('\n\n'),
        }).catch((error: unknown) => {
          request.log.error({ err: error }, 'Password reset mail failed');
        });
      }
      return reply.status(204).send(null);
    }
  );
});
