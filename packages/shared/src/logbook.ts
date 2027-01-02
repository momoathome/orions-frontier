import { z } from 'zod';
import { AllianceRelationKindSchema, AllianceRoleSchema } from './alliance.js';
import { QueuedJobKindSchema } from './building.js';
import { BombTargetSchema, LostLevelsSchema } from './combat.js';
import { ResourceMapSchema } from './resource.js';

const shipsSchema = z.object({ spacecraftKey: z.string(), amount: z.number() });
const allianceRefSchema = z.object({ id: z.string(), tag: z.string(), name: z.string() });
const combatOutcomeSchema = z.object({
  winner: z
    .enum(['attacker', 'defender'])
    .nullable()
    .describe('Null when the fleet turned back without a fight.'),
  turnedBack: z
    .enum(['target_allied', 'target_destroyed'])
    .nullable()
    .describe('Why the fleet turned back, else null.'),
  attackerLosses: z.number().describe('Ships.'),
  defenderLosses: z.number().describe('Ships.'),
  integrityDamage: z
    .number()
    .nullable()
    .describe('Defender only; null for the attacker, except in older entries.'),
  bombersShotDown: z
    .number()
    .optional()
    .describe('Bombers that Point Defense took; missing in older entries.'),
  defenderIntegrity: z
    .number()
    .nullable()
    .describe(
      'Station integrity after the combat; the attacker sees it only after a hit, in coarse steps.'
    ),
  stationDestroyed: z.boolean(),
  bombTarget: BombTargetSchema.nullable()
    .optional()
    .describe('What the bombers aimed at; null without bombers, missing in older entries.'),
  levelsLost: z.number().optional().describe('Levels the target lost; missing in older entries.'),
  lostLevels: LostLevelsSchema.optional().describe('Per building or upgrade, defender only.'),
  leftoverDamage: z.number().optional().describe('Damage that stayed, defender only.'),
});

/** What each entry type says, for tools and translations; `summary` is the same as a sentence. */
export const logbookDataSchemas = {
  building_completed: z.object({ buildingKey: z.string(), newLevel: z.number() }),
  defense_completed: z.object({ defenseKey: z.string(), newLevel: z.number() }),
  spacecraft_completed: shipsSchema,
  miners_assigned: shipsSchema.extend({
    asteroidName: z.string(),
    resourceKey: z.string(),
    rerouted: z.boolean(),
  }),
  warp_skipped: shipsSchema,
  storage_full: shipsSchema,
  transport_delivered: shipsSchema.extend({
    delivered: ResourceMapSchema,
    returned: ResourceMapSchema,
  }),
  research_completed: z.object({ technologyKey: z.string(), newLevel: z.number() }),
  queue_job_dropped: z.object({
    kind: QueuedJobKindSchema,
    key: z.string(),
    targetLevel: z.number(),
    refunded: ResourceMapSchema,
  }),
  world_mission_completed: z.object({ missionType: z.string(), stage: z.string() }),
  colony_established: z.object({ sectorX: z.number(), sectorY: z.number() }),
  combat_resolved: combatOutcomeSchema,
  combat_defended: combatOutcomeSchema,
  loot_delivered: z.object({ credited: ResourceMapSchema }),
  alliance: z.object({
    event: z.enum([
      'founded',
      'joined',
      'left',
      'kicked',
      'role_changed',
      'renamed',
      'description_changed',
      'disbanded',
      'circular',
      'relation_proposed',
      'relation_started',
      'relation_ended',
    ]),
    alliance: allianceRefSchema.describe('For relations the side that acted.'),
    role: AllianceRoleSchema.nullable().describe('Your new role, with `role_changed` only.'),
    relation: z
      .object({ kind: AllianceRelationKindSchema, with: allianceRefSchema })
      .nullable()
      .describe('With the relation events only.'),
  }),
  onboarding_chapter_completed: z.object({ chapter: z.number() }),
  achievement_unlocked: z.object({ achievementKey: z.string(), tier: z.number() }),
  station_changed_by_operator: z.object({
    change: z.enum(['renamed', 'moved']),
    name: z.string().describe('The name of the station after the change.'),
    previousName: z.string().nullable().describe('With `renamed` only.'),
    sector: z
      .object({ x: z.number(), y: z.number() })
      .nullable()
      .describe('The new sector, with `moved` only.'),
  }),
  operator_grant: z.object({ resources: ResourceMapSchema, ships: z.array(shipsSchema) }),
  flight_ended_by_operator: z.object({
    flight: z.string().describe('What kind of flight, e.g. `mining` or `expedition`.'),
    station: z.string().describe('Where its ships and cargo are now.'),
    credited: ResourceMapSchema,
  }),
};
export type LogbookEntryType = keyof typeof logbookDataSchemas;
export type LogbookData = {
  [K in LogbookEntryType]: z.infer<(typeof logbookDataSchemas)[K]>;
};

const entryOf = <T extends LogbookEntryType, D extends z.ZodType>(type: T, data: D) =>
  z.object({
    id: z.string(),
    type: z.literal(type),
    stationId: z.string().nullable(),
    summary: z.string().describe('The entry as an English sentence.'),
    data: z
      .nullable(data)
      .describe(
        'The entry as data; null for entries from before this field existed, and with an API token for offers of a pact.'
      ),
    occurredAt: z.iso.datetime(),
    combatId: z.string().nullable().describe('The combat report behind a combat or loot entry.'),
  });

export const LogbookEntrySchema = z
  .discriminatedUnion('type', [
    entryOf('building_completed', logbookDataSchemas.building_completed),
    entryOf('defense_completed', logbookDataSchemas.defense_completed),
    entryOf('spacecraft_completed', logbookDataSchemas.spacecraft_completed),
    entryOf('miners_assigned', logbookDataSchemas.miners_assigned),
    entryOf('warp_skipped', logbookDataSchemas.warp_skipped),
    entryOf('storage_full', logbookDataSchemas.storage_full),
    entryOf('transport_delivered', logbookDataSchemas.transport_delivered),
    entryOf('research_completed', logbookDataSchemas.research_completed),
    entryOf('queue_job_dropped', logbookDataSchemas.queue_job_dropped),
    entryOf('world_mission_completed', logbookDataSchemas.world_mission_completed),
    entryOf('colony_established', logbookDataSchemas.colony_established),
    entryOf('combat_resolved', logbookDataSchemas.combat_resolved),
    entryOf('combat_defended', logbookDataSchemas.combat_defended),
    entryOf('loot_delivered', logbookDataSchemas.loot_delivered),
    entryOf('alliance', logbookDataSchemas.alliance),
    entryOf('onboarding_chapter_completed', logbookDataSchemas.onboarding_chapter_completed),
    entryOf('achievement_unlocked', logbookDataSchemas.achievement_unlocked),
    entryOf('station_changed_by_operator', logbookDataSchemas.station_changed_by_operator),
    entryOf('operator_grant', logbookDataSchemas.operator_grant),
    entryOf('flight_ended_by_operator', logbookDataSchemas.flight_ended_by_operator),
  ])
  .meta({
    id: 'LogbookEntry',
    description: 'One persisted, player-facing game event, newest first.',
  });
export type LogbookEntry = z.infer<typeof LogbookEntrySchema>;
