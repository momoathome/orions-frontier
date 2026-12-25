import { AuthResponseSchema, LoginRequestSchema } from '@orions-frontier/shared';
import { loginUser } from '../../services/auth/index.js';
import { AUTH_RATE_LIMIT, defineRoute, errorResponses } from '../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/login',
    {
      schema: {
        summary: 'Log in',
        body: LoginRequestSchema,
        response: { 200: AuthResponseSchema, ...errorResponses },
      },
      config: { rateLimit: AUTH_RATE_LIMIT },
    },
    async (request) => {
      const { email, password } = request.body;
      const { tokenVersion, ...user } = await loginUser(email, password);
      const token = app.jwt.sign({ userId: user.id, role: user.role, tokenVersion });

      return { token, user };
    }
  );
});
