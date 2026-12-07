import { TransportCargoSchema, TransportShipmentSchema } from '@orions-frontier/shared';
import { z } from 'zod';
import { authenticate } from '../../../../middleware/auth.js';
import { startTransport } from '../../../../services/transport/index.js';
import { defineRoute, shipAmount, stationParams, errorResponses } from '../../../../lib/route.js';

const BodySchema = z.object({
  targetStationId: z.uuid(),
  spacecraftKey: z.string().min(1),
  amount: shipAmount,
  cargo: TransportCargoSchema,
  warp: z.boolean().default(false),
});

export default defineRoute(async (app) => {
  app.post(
    '/',
    {
      onRequest: [authenticate],
      schema: {
        summary: 'Send resources to another own station',
        description:
          'Freighters carry the cargo to another of the user’s stations; what does not fit there flies back.',
        params: stationParams,
        body: BodySchema,
        response: { 201: TransportShipmentSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const shipment = await startTransport({
        userId: request.user.userId,
        stationId: request.params.stationId,
        ...request.body,
      });
      return reply.status(201).send(shipment);
    }
  );
});
