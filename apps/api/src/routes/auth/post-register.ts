import { AuthResponseSchema, RegisterRequestSchema } from '@orions-frontier/shared';
import { registerUser } from '../../services/auth/index.js';
import { defineRoute, errorResponses, REGISTER_RATE_LIMIT } from '../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/register',
    {
      schema: {
        summary: 'Register an account',
        body: RegisterRequestSchema,
        response: { 201: AuthResponseSchema, ...errorResponses },
      },
      config: { rateLimit: REGISTER_RATE_LIMIT },
    },
    async (request, reply) => {
      const { username, email, password } = request.body;
      const user = await registerUser(username, email, password);
      const token = app.jwt.sign({ userId: user.id, role: user.role });

      return reply.status(201).send({ token, user });
    }
  );
});
