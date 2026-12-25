import { z } from 'zod';

export const logbookEntryTypes = [
  'building_completed',
  'defense_completed',
  'spacecraft_completed',
  'miners_assigned',
  'warp_skipped',
  'storage_full',
  'transport_delivered',
  'research_completed',
  'queue_job_dropped',
  'world_mission_completed',
  'colony_established',
  'combat_resolved',
  'combat_defended',
  'loot_delivered',
  'alliance',
  'onboarding_chapter_completed',
  'achievement_unlocked',
] as const;
export const LogbookEntryTypeSchema = z.enum(logbookEntryTypes);
export type LogbookEntryType = z.infer<typeof LogbookEntryTypeSchema>;

export const LogbookEntrySchema = z
  .object({
    id: z.string(),
    type: LogbookEntryTypeSchema,
    stationId: z.string().nullable(),
    summary: z.string(),
    occurredAt: z.iso.datetime(),
    combatId: z.string().nullable().describe('The combat report behind a combat or loot entry.'),
  })
  .meta({
    id: 'LogbookEntry',
    description: 'One persisted, player-facing game event, newest first.',
  });
export type LogbookEntry = z.infer<typeof LogbookEntrySchema>;
