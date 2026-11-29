import { z } from 'zod';
import { AppError, ErrorCode } from '@orions-frontier/shared';
import { authenticate } from '../../../middleware/auth.js';
import { listWorldWrecks } from '../../../services/map/index.js';
import { defineRoute } from '../../../lib/route.js';

// Radius 12 is 625 generated sectors, about 0.2 s; larger would stall the API process.
const QuerySchema = z.object({ radius: z.coerce.number().int().min(0).max(12).default(8) });

/** GET /api/admin/wrecks: where the world seed places wrecks, for the admin map menu. */
export default defineRoute(async (app) => {
  app.get(
    '/',
    { onRequest: [authenticate], schema: { querystring: QuerySchema } },
    async (request) => {
      if (request.user.role !== 'admin') throw new AppError(ErrorCode.FORBIDDEN, 'Admins only');
      return { wrecks: await listWorldWrecks(request.query.radius) };
    }
  );
});
