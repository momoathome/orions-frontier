import { z } from 'zod';
import {
  AdminFlightPageSchema,
  FlightKindSchema,
  FlightOwnerSchema,
} from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../../middleware/auth.js';
import { getFlights } from '../../../../services/admin/index.js';
import { defineRoute, errorResponses, pageQuery } from '../../../../lib/route.js';

const QuerySchema = pageQuery.extend({
  kind: FlightKindSchema.optional(),
  owner: FlightOwnerSchema.optional(),
  sectorId: z.uuid().optional(),
  failing: z.literal('true').optional().describe('Only flights that failed to settle.'),
});

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'List flights under way',
        description: 'Next arrival first; every filter given must match.',
        querystring: QuerySchema,
        response: { 200: AdminFlightPageSchema, ...errorResponses },
      },
    },
    async ({ query: { limit, offset, failing, ...filters } }) =>
      getFlights({ ...filters, failing: failing === 'true' }, { limit, offset })
  );
});
