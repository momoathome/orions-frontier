import { StationNameSchema, StationSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { createStation } from '../../services/station/index.js';
import { seedBotsForNewPlayer } from '../../services/bot/index.js';
import { defineRoute, errorResponses } from '../../lib/route.js';

const CreateStationSchema = z.object({
  name: StationNameSchema,
  slotId: z.uuid().optional(),
});

export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Found the first station',
        description: 'On the chosen spawn slot, else the preselection; adds bots to the world.',
        body: CreateStationSchema,
        response: { 201: StationSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const { name, slotId } = request.body;
      const userId = request.user.userId;
      const station = await createStation(userId, { name, slotId });
      void seedBotsForNewPlayer(userId, station.sectorId).catch((error: unknown) => {
        app.log.error({ error, sectorId: station.sectorId }, 'Failed to provision player bots');
      });

      return reply.status(201).send(station);
    }
  );
});
