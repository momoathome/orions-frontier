import { AdminContractsSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../middleware/auth.js';
import { getContracts } from '../../../services/admin/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Get what the Orion Relay would offer the players',
        description:
          'A trial run: nothing is stored or shown to them. Computed at most once per five minutes.',
        response: { 200: AdminContractsSchema, ...errorResponses },
      },
    },
    async () => getContracts()
  );
});
