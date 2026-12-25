import { AuthResponseSchema, ChangePasswordRequestSchema } from '@orions-frontier/shared';
import { AUTH_RATE_LIMIT, defineRoute, errorResponses } from '../../lib/route.js';
import { authenticate } from '../../middleware/auth.js';
import { changePassword } from '../../services/auth/index.js';

export default defineRoute(async (app) => {
  app.post(
    '/password',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Change the password; ends every other session and returns a new token',
        body: ChangePasswordRequestSchema,
        response: { 200: AuthResponseSchema, ...errorResponses },
      },
      config: { rateLimit: AUTH_RATE_LIMIT },
    },
    async (request) => {
      const { currentPassword, newPassword } = request.body;
      const { tokenVersion, ...user } = await changePassword(
        request.user.userId,
        currentPassword,
        newPassword
      );
      const token = app.jwt.sign({ userId: user.id, role: user.role, tokenVersion });
      return { token, user };
    }
  );
});
