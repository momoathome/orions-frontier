import {
  AppError,
  ErrorCode,
  ResetPasswordRequestSchema,
  type JwtPayload,
} from '@orions-frontier/shared';
import { z } from 'zod';
import { AUTH_RATE_LIMIT, defineRoute, errorResponses } from '../../lib/route.js';
import { resetPassword } from '../../services/auth/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/reset-password',
    {
      schema: {
        summary: 'Set a new password with a mailed link; ends every session',
        body: ResetPasswordRequestSchema,
        response: { 204: z.null(), ...errorResponses },
      },
      config: { rateLimit: AUTH_RATE_LIMIT },
    },
    async (request, reply) => {
      let payload: JwtPayload;
      try {
        payload = app.jwt.verify<JwtPayload>(request.body.token, { key: app.resetTokenKey });
      } catch {
        throw new AppError(ErrorCode.INVALID_INPUT, 'This link was already used or has expired');
      }
      await resetPassword(payload, request.body.newPassword);
      return reply.status(204).send(null);
    }
  );
});
