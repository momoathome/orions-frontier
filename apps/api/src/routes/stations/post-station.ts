import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { createStation } from '../../services/station/index.js';
import { seedBotsForNewPlayer } from '../../services/bot/index.js';
import { defineRoute } from '../../lib/route.js';

const CreateStationSchema = z.object({
  name: z.string().trim().min(1).max(128),
  slotId: z.uuid().optional(),
});

/**
 * POST /api/stations
 * Founds the player's first station on the chosen slot (else the preselection) and adds bots.
 */
export default defineRoute(async (app) => {
  app.post(
    '/',
    { onRequest: [authenticate], schema: { body: CreateStationSchema } },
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
