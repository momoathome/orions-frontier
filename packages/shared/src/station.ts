import { z } from 'zod';
import { StationVisualProfileSchema } from './world.js';

export const STATION_NAME_MAX = 128;
export const StationNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(STATION_NAME_MAX)
  // PostgreSQL cannot store it.
  .refine((name) => !name.includes('\0'), 'Must not contain a null character');

export const StationSchema = z
  .object({
    id: z.string(),
    userId: z.string(),
    sectorId: z.string(),
    name: z.string(),
    x: z.number(),
    y: z.number(),
    scannerRange: z.number().describe('World units, with Sensor Arrays.'),
    visualProfile: StationVisualProfileSchema,
    integrity: z
      .number()
      .describe(
        'Percent of the building levels above 1 that still stand, out of those at their peak; below 50 a strong enough hit on the Core destroys the station.'
      ),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Station', description: 'One of the player’s own stations.' });
export type Station = z.infer<typeof StationSchema>;
