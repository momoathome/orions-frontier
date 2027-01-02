import { z } from 'zod';
import { BuildingKeySchema, QueuedJobSchema, ResourceCostSchema } from './building.js';

export const researchKeys = [
  'extraction_algorithms',
  'cargo_compression',
  'hardened_storage',
  'auto_reroute',
  'smart_mining',
  'deep_core_drilling',
  'autonomous_fleet',
  'ion_propulsion',
  'sensor_arrays',
  'spectral_analysis',
  'long_range_survey',
  'signature_analysis',
  'linked_alliance_scanner',
  'warp_drive',
  'colony_logistics',
  'deep_spectral_analysis',
  'frontier_charter',
  'construction_robotics',
  'fabrication_lines',
  'parallel_shipyards',
  'parallel_construction',
  'research_network',
  'prefab_colonies',
  'nanite_assembly',
  'weapons',
  'armor',
  'shields',
  'damage_control',
  'structural_reinforcement',
  'fleet_coordination',
  'capital_hulls',
  'siege_doctrine',
] as const;

export const ResearchKeySchema = z.enum(researchKeys);
export type ResearchKey = z.infer<typeof ResearchKeySchema>;
export const ResearchLaneSchema = z.enum(['extraction', 'sensors', 'engineering', 'military']);
export type ResearchLane = z.infer<typeof ResearchLaneSchema>;
export const ResearchKindSchema = z.enum(['stat', 'capability']);
export type ResearchKind = z.infer<typeof ResearchKindSchema>;
export const ResearchTierSchema = z.literal([1, 2, 3, 4, 5]);
export type ResearchTier = z.infer<typeof ResearchTierSchema>;

/** Reached level per research; a missing key means level 0. */
export const ResearchLevelsSchema = z.partialRecord(ResearchKeySchema, z.number());
export type ResearchLevels = z.infer<typeof ResearchLevelsSchema>;
export const BuildingLevelsSchema = z.partialRecord(BuildingKeySchema, z.number());
export type BuildingLevels = z.infer<typeof BuildingLevelsSchema>;

export const RequirementsSchema = z
  .object({
    research: ResearchLevelsSchema.optional(),
    buildings: BuildingLevelsSchema.optional(),
  })
  .meta({ id: 'Requirements' });
export type Requirements = z.infer<typeof RequirementsSchema>;

export const RequirementBlockerSchema = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('maxed') }),
    z.object({
      type: z.literal('research'),
      key: ResearchKeySchema,
      level: z.number(),
      current: z.number(),
    }),
    z.object({
      type: z.literal('building'),
      key: BuildingKeySchema,
      level: z.number(),
      current: z.number(),
    }),
    z
      .object({ type: z.literal('lab_cap'), level: z.number(), current: z.number() })
      .describe('Research levels never exceed the highest Laboratory level.'),
  ])
  .meta({
    id: 'RequirementBlocker',
    description:
      'Why something cannot be started or built yet, in the order a player should fix it.',
  });
export type RequirementBlocker = z.infer<typeof RequirementBlockerSchema>;

export const ResearchEffectSchema = z
  .object({
    label: z.string(),
    perLevel: z.number().describe('Percent points per level, or a plain number for `count`.'),
    format: z.enum(['percent', 'percent_less', 'count']),
  })
  .meta({
    id: 'ResearchEffect',
    description: 'How a stat research reads in the UI: "+5% Mining rate" per level.',
  });
export type ResearchEffect = z.infer<typeof ResearchEffectSchema>;

export const ResearchDefinitionSchema = z
  .object({
    key: ResearchKeySchema,
    name: z.string(),
    description: z.string(),
    lane: ResearchLaneSchema,
    tier: ResearchTierSchema,
    kind: ResearchKindSchema,
    maxLevel: z.number(),
    requirements: RequirementsSchema.describe('Requirements for level 1, on top of the tier gate.'),
    levelRequirements: z
      .record(z.string(), RequirementsSchema)
      .optional()
      .describe('Extra requirements for higher levels, keyed by level.'),
    effect: ResearchEffectSchema.nullable(),
  })
  .meta({ id: 'ResearchDefinition' });
export type ResearchDefinition = z.infer<typeof ResearchDefinitionSchema>;

export type ResearchCost = z.infer<typeof ResourceCostSchema>;

export const ResearchTechnologySchema = z
  .object({
    definition: ResearchDefinitionSchema,
    level: z.number(),
    startedAt: z.iso.datetime().nullable(),
    completesAt: z.iso.datetime().nullable(),
    queuedLevel: z.number().describe('Level once running and queued research is done.'),
    next: z
      .object({
        level: z.number(),
        costs: z.array(ResourceCostSchema),
        durationSeconds: z.number(),
        requirements: RequirementsSchema,
      })
      .nullable()
      .describe('The next level to order, `queuedLevel + 1`; null once maxed.'),
    blockers: z
      .array(RequirementBlockerSchema)
      .describe(
        'Against queued levels, so a level whose prerequisite is queued can be queued too.'
      ),
  })
  .meta({ id: 'ResearchTechnology' });
export type ResearchTechnology = z.infer<typeof ResearchTechnologySchema>;

export const ResearchStateSchema = z
  .object({
    slots: z.number(),
    highestLaboratory: z.number(),
    laboratories: z
      .array(z.number())
      .describe('Laboratory level at each active station; together they set research speed.'),
    queue: z.array(QueuedJobSchema).describe('Research waiting for a slot, in order.'),
    pausedJobIds: z
      .array(z.string())
      .describe('Queued jobs that wait until a lost building level is back.'),
    technologies: z.array(ResearchTechnologySchema),
  })
  .meta({ id: 'ResearchState' });
export type ResearchState = z.infer<typeof ResearchStateSchema>;
