import { authenticate } from '../../middleware/auth.js';
import { AppError, AuthenticatedUserSchema, ErrorCode } from '@orions-frontier/shared';
import { findUserById, toAuthenticatedUser } from '../../services/auth/index.js';
import { defineRoute, errorResponses } from '../../lib/route.js';

export default defineRoute(async (app) => {
  const schema = {
    summary: 'Get the current user',
    response: { 200: AuthenticatedUserSchema, ...errorResponses },
  };
  app.get('/me', { onRequest: [authenticate], schema }, async (request) => {
    const user = await findUserById(request.user.userId);

    if (!user) {
      throw new AppError(ErrorCode.NOT_FOUND, 'User not found');
    }

    return toAuthenticatedUser(user);
  });
});
