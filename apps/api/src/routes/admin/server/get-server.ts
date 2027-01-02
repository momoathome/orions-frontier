import { AdminServerSchema } from '@orions-frontier/shared';
import { authenticateAdmin } from '../../../middleware/auth.js';
import { getServerState } from '../../../services/admin/index.js';
import { getSimulationState } from '../../../services/simulation/index.js';
import { defineRoute, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/',
    {
      onRequest: [authenticateAdmin],
      schema: {
        summary: 'Get the state of the server',
        description: 'Version, last backup, simulation, and the errors of the last 24 hours.',
        response: { 200: AdminServerSchema, ...errorResponses },
      },
    },
    async () => getServerState(await getSimulationState())
  );
});
