import { StationDefenseUpgradeWithDefinitionSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../middleware/auth.js';
import { startDefenseUpgrade } from '../../../services/station/index.js';
import { defenseUpgradeKeys } from '@orions-frontier/shared';
import { defineRoute, stationParams, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.post(
    '/defense/:upgradeKey/upgrade',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Upgrade a defense',
        description:
          'Pays the next level and starts it, or queues it while the build slots are busy.',
        params: stationParams.extend({ upgradeKey: z.enum(defenseUpgradeKeys) }),
        response: { 200: StationDefenseUpgradeWithDefinitionSchema, ...errorResponses },
      },
    },
    async (request) => {
      const { stationId, upgradeKey } = request.params;

      return startDefenseUpgrade(stationId, upgradeKey, request.user.userId, undefined, true);
    }
  );
});
