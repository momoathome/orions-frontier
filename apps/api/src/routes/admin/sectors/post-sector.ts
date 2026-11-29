import { z } from 'zod';
import { AppError, ErrorCode } from '@orions-frontier/shared';
import { authenticate } from '../../../middleware/auth.js';
import { unlockSectorForDev } from '../../../services/map/index.js';
import { defineRoute } from '../../../lib/route.js';

const coordinate = z.number().int().min(-1_000).max(1_000);
const BodySchema = z.object({ sectorX: coordinate, sectorY: coordinate });

/** POST /api/admin/sectors: creates a sector outside production, for inspecting the map. */
export default defineRoute(async (app) => {
  app.post('/', { onRequest: [authenticate], schema: { body: BodySchema } }, async (request) => {
    if (request.user.role !== 'admin') throw new AppError(ErrorCode.FORBIDDEN, 'Admins only');
    return { sectorId: await unlockSectorForDev(request.body.sectorX, request.body.sectorY) };
  });
});
