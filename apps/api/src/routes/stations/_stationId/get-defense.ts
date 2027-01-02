import { StationDefenseResponseSchema } from '@orions-frontier/shared';
import { authenticateRead } from '../../../middleware/auth.js';
import {
  getStationDefenseDamage,
  getStationDefenseUpgrades,
  ownStation,
} from '../../../services/station/index.js';
import { getStationDefensePower } from '../../../services/combat/index.js';
import { gameNow } from '../../../lib/game-execution-context.js';
import { defineRoute, stationParams, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/defense',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'List station defense upgrades',
        params: stationParams,
        response: { 200: StationDefenseResponseSchema, ...errorResponses },
      },
    },
    async (request) => {
      const { stationId } = request.params;
      const ownedStationId = await ownStation(request.user.userId, stationId);

      const { userId } = request.user;
      const [upgrades, power, damage] = await Promise.all([
        getStationDefenseUpgrades(ownedStationId, userId),
        getStationDefensePower({ id: ownedStationId, userId }),
        getStationDefenseDamage(ownedStationId, gameNow()),
      ]);
      return { stationId: ownedStationId, upgrades, power, ...damage };
    }
  );
});
