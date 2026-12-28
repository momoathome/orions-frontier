import { AsteroidDetailSchema } from '@orions-frontier/shared';
import { AppError, ErrorCode } from '@orions-frontier/shared';
import { authenticateRead } from '../../../middleware/auth.js';
import { getAsteroidById } from '../../../services/world/index.js';
import { defineRoute, idParams, scannerBypassQuery, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'Get an asteroid',
        description:
          'Veins only once the asteroid is scanned or revealed; unknown asteroids answer 404.',
        params: idParams,
        querystring: scannerBypassQuery,
        response: { 200: AsteroidDetailSchema, ...errorResponses },
      },
    },
    async (request) => {
      const scannerBypass = request.user.role === 'admin' && request.query.scannerBypass === 'true';
      const asteroid = await getAsteroidById(request.params.id, request.user.userId, scannerBypass);

      if (!asteroid) throw new AppError(ErrorCode.NOT_FOUND, 'Asteroid not found');
      return asteroid;
    }
  );
});
