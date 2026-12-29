import { z } from 'zod';
import { authenticateAdmin } from '../../../middleware/auth.js';
import { unlockSectorForDev } from '../../../services/map/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

const coordinate = z.number().int().min(-1_000).max(1_000);
const BodySchema = z.object({ sectorX: coordinate, sectorY: coordinate });

export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Create a sector',
        description: 'Outside production only, for inspecting the map.',
        body: BodySchema,
        response: { 200: z.object({ sectorId: z.string() }), ...errorResponses },
      },
    },
    async (request) => ({
      sectorId: await unlockSectorForDev(request.body.sectorX, request.body.sectorY),
    })
  );
});
