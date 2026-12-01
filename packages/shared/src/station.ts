import { z } from 'zod';
import { StationVisualProfileSchema } from './world.js';

export const StationSchema = z
  .object({
    id: z.string(),
    userId: z.string(),
    sectorId: z.string(),
    name: z.string(),
    x: z.number(),
    y: z.number(),
    scannerRange: z.number(),
    visualProfile: StationVisualProfileSchema,
    integrity: z
      .number()
      .describe('0–100; regenerates +1 per full hour, computed on read. 0 destroys the station.'),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Station', description: 'One of the player’s own stations.' });
export type Station = z.infer<typeof StationSchema>;
