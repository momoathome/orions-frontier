import { SlotMapResponseSchema } from '@orions-frontier/shared';
import { authenticateRead } from '../../../middleware/auth.js';
import { getSlotMap } from '../../../services/map/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'List spawn slots',
        description: 'Sectors and slots for the start choice and the map.',
        response: { 200: SlotMapResponseSchema, ...errorResponses },
      },
    },
    async () => getSlotMap()
  );
});
