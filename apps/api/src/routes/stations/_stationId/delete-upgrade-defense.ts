import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { cancelDefenseUpgrade } from '../../../services/station/index.js';
import { defenseUpgradeKeys } from '@orions-frontier/shared';
import { defineRoute, stationParams, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.delete(
    '/defense/:upgradeKey/upgrade',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Cancel a defense upgrade',
        description: 'Refunds as far as storage allows.',
        params: stationParams.extend({ upgradeKey: z.enum(defenseUpgradeKeys) }),
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      const { stationId, upgradeKey } = request.params;
      await cancelDefenseUpgrade(stationId, upgradeKey, request.user.userId);
      return reply.status(204).send(null);
    }
  );
});
