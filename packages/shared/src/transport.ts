import { z } from 'zod';
import { ResourceKeySchema } from './resource.js';

/** Cargo a freighter loads: whole, non-negative amounts per resource. */
export const TransportCargoSchema = z.partialRecord(ResourceKeySchema, z.number().int().min(0));
export type TransportCargo = z.infer<typeof TransportCargoSchema>;

export const TransportShipmentSchema = z
  .object({
    tripId: z.string(),
    arrivesAt: z.iso.datetime(),
  })
  .meta({ id: 'TransportShipment', description: 'A transport on its way to the target station.' });
export type TransportShipment = z.infer<typeof TransportShipmentSchema>;

export const TransportRouteSchema = z
  .object({
    id: z.string(),
    fromStationId: z.string(),
    toStationId: z.string(),
    spacecraftKey: z.string(),
    amount: z.number().int(),
    resourceKey: ResourceKeySchema,
    keepAmount: z.number().int().describe('Stock the origin keeps; each leg loads only the rest.'),
    waiting: z
      .boolean()
      .describe('Its freighters wait at the origin until the Dock has room for them in flight.'),
  })
  .meta({
    id: 'TransportRoute',
    description:
      'Freighters that shuttle one resource between two own stations until the route is ended.',
  });
export type TransportRoute = z.infer<typeof TransportRouteSchema>;
