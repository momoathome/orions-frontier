import { StationSpacecraftsResponseSchema } from '@orions-frontier/shared';
import { authenticateRead } from '../../../middleware/auth.js';
import {
  getStationHangar,
  getStationShipyard,
  getStationSpacecrafts,
  ownStation,
} from '../../../services/station/index.js';
import { defineRoute, stationParams, errorResponses } from '../../../lib/route.js';

export default defineRoute(async (app) => {
  app.get(
    '/spacecrafts',
    {
      onRequest: [authenticateRead],
      schema: {
        summary: 'List station spacecraft',
        description: 'Fleet, build orders and the definitions with costs.',
        params: stationParams,
        response: { 200: StationSpacecraftsResponseSchema, ...errorResponses },
      },
    },
    async (request) => {
      const { stationId } = request.params;
      const ownedStationId = await ownStation(request.user.userId, stationId);

      const [spacecrafts, hangar, shipyard] = await Promise.all([
        getStationSpacecrafts(ownedStationId),
        getStationHangar(ownedStationId),
        getStationShipyard(ownedStationId),
      ]);

      return { stationId: ownedStationId, spacecrafts, hangar, ...shipyard };
    }
  );
});
