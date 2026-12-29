import { z } from 'zod';
import { LogbookEntrySchema } from './logbook.js';
import { ResourceMapSchema } from './resource.js';

/** What happened during the player's latest absence. */
export const AwayReportSchema = z
  .object({
    since: z.iso.datetime(),
    until: z.iso.datetime(),
    delivered: ResourceMapSchema.describe('Stored from mining and salvage, all stations.'),
    looted: ResourceMapSchema.describe('Stored from raids, all stations.'),
    lost: z
      .array(z.object({ stationId: z.string(), resources: ResourceMapSchema }))
      .describe('Cargo without room in storage, the station that lost most first.'),
    entries: z
      .array(LogbookEntrySchema)
      .describe('Combats, completed work and what stalled, newest first, at most 200.'),
  })
  .meta({ id: 'AwayReport' });
export type AwayReport = z.infer<typeof AwayReportSchema>;
