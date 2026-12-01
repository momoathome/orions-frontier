import { AdminWreckSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { AppError, ErrorCode } from '@orions-frontier/shared';
import { authenticate } from '../../../middleware/auth.js';
import { listWorldWrecks } from '../../../services/map/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

// Radius 12 is 625 generated sectors, about 0.2 s; larger would stall the API process.
const QuerySchema = z.object({ radius: z.coerce.number().int().min(0).max(12).default(8) });

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'List seeded wrecks',
        description: 'Where the world seed places wrecks, for the admin map menu. Admins only.',
        querystring: QuerySchema,
        response: { 200: z.object({ wrecks: z.array(AdminWreckSchema) }), ...errorResponses },
      },
    },
    async (request) => {
      if (request.user.role !== 'admin') throw new AppError(ErrorCode.FORBIDDEN, 'Admins only');
      return { wrecks: await listWorldWrecks(request.query.radius) };
    }
  );
});
