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
        'Regenerates +1 per full hour up to maxIntegrity, computed on read. 0 destroys it.'
      ),
    maxIntegrity: z.number().describe('100, or 125 with Structural Reinforcement.'),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Station', description: 'One of the player’s own stations.' });
export type Station = z.infer<typeof StationSchema>;
