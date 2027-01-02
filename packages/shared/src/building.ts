import { z } from 'zod';
import { ResourceKeySchema } from './resource.js';

export const buildingKeys = [
  'core',
  'shipyard',
  'warehouse',
  'scanner',
  'dock',
  'hangar',
  'laboratory',
] as const;

export const BuildingKeySchema = z.enum(buildingKeys);
export type BuildingKey = z.infer<typeof BuildingKeySchema>;

/** The buildings that house crews; `crewBuilding` in game-config says which ship belongs where. */
export const CrewBuildingSchema = BuildingKeySchema.extract(['dock', 'hangar']);
export type CrewBuilding = z.infer<typeof CrewBuildingSchema>;

export const BuildingEffectTypeSchema = z.enum([
  'construction_speed',
  'dock_capacity',
  'hangar_capacity',
  'spacecraft_production_bonus',
  'storage_capacity',
  'protected_storage',
  'scanner_range',
  'research_speed',
]);
export type BuildingEffectType = z.infer<typeof BuildingEffectTypeSchema>;

/** Static game config of a building. */
export const BuildingDefinitionSchema = z
  .object({
    key: BuildingKeySchema,
    name: z.string(),
    description: z.string(),
    image: z.string().nullable(),
    baseBuildTime: z
      .number()
      .describe('Seconds for level 1; each level takes 1.45 times as long, before speed-ups.'),
    maxLevel: z.number(),
    effectType: BuildingEffectTypeSchema,
  })
  .meta({ id: 'BuildingDefinition' });
export type BuildingDefinition = z.infer<typeof BuildingDefinitionSchema>;

/** Amount of one resource an upgrade, ship or research level costs. */
export const ResourceCostSchema = z
  .object({ resourceKey: ResourceKeySchema, amount: z.number().describe('Resource units.') })
  .meta({ id: 'ResourceCost' });
export type BuildingUpgradeCost = z.infer<typeof ResourceCostSchema>;

export const BuildingEffectSchema = z
  .object({
    type: BuildingEffectTypeSchema,
    value: z
      .number()
      .describe(
        'Percent off the time for construction_speed, spacecraft_production_bonus and research_speed; crew places for dock_capacity and hangar_capacity; units per resource for storage_capacity and protected_storage; world units for scanner_range.'
      ),
  })
  .meta({ id: 'BuildingEffect' });
export type BuildingEffect = z.infer<typeof BuildingEffectSchema>;

export const queuedJobKinds = ['building', 'defense', 'research'] as const;
export const QueuedJobKindSchema = z.enum(queuedJobKinds);
export type QueuedJobKind = z.infer<typeof QueuedJobKindSchema>;

export const QueuedJobSchema = z
  .object({
    id: z.string(),
    kind: QueuedJobKindSchema,
    key: z.string(),
    targetLevel: z.number(),
    stationId: z.string(),
    paidCost: z.array(ResourceCostSchema),
  })
  .meta({
    id: 'QueuedJob',
    description:
      'A paid upgrade or research level waiting for a free slot. Building and defense jobs queue per station, research per account; `stationId` is the station that paid.',
  });
export type QueuedJob = z.infer<typeof QueuedJobSchema>;

const repair = z.boolean().describe('A level the station had before: half the build time.');

export const BuildSlotsSchema = z
  .object({
    used: z.number(),
    total: z.number(),
    running: z
      .array(
        z.object({
          kind: z.enum(['building', 'defense']),
          key: z.string(),
          targetLevel: z.number(),
          endsAt: z.iso.datetime(),
          repair,
        })
      )
      .describe('Building and defense upgrades in a slot now, soonest first.'),
    queue: z
      .array(z.object({ ...QueuedJobSchema.shape, repair }))
      .describe('Building and defense jobs waiting for a slot, in order.'),
  })
  .meta({
    id: 'BuildSlots',
    description: 'Build slots of a station; building and defense upgrades share them.',
  });
export type BuildSlots = z.infer<typeof BuildSlotsSchema>;

/** Only for a level the station had before: it costs half the resources and half the time. */
export const RepairSchema = z
  .object({
    fullCosts: z
      .array(ResourceCostSchema)
      .describe('What the level costs without the repair discount; `upgradeCosts` has it.'),
  })
  .meta({ id: 'Repair' });
export type Repair = z.infer<typeof RepairSchema>;

const peakLevel = z.number().describe('The highest level it ever had on this station.');

export const StationBuildingWithDefinitionSchema = z
  .object({
    definition: BuildingDefinitionSchema,
    level: z.number(),
    peakLevel,
    damage: z
      .number()
      .describe('Leftover of bomber hits, rounded up; heals a tenth of `toughness` per hour.'),
    toughness: z.number().describe('Damage that takes the current level.'),
    repair: RepairSchema.nullable().describe('Set when the next level to order is a repair.'),
    upgradeEndsAt: z.iso.datetime().nullable(),
    isUpgrading: z.boolean(),
    effects: z.array(BuildingEffectSchema),
    nextLevelEffects: z.array(BuildingEffectSchema).nullable(),
    queuedLevel: z
      .number()
      .describe('Level once the running upgrade and the queued jobs are done.'),
    upgradeCosts: z
      .array(ResourceCostSchema)
      .describe('Cost of the next level to order, `queuedLevel + 1`.'),
    unlockMilestones: z
      .record(z.string(), z.array(z.string()))
      .describe('What each building level unlocks, keyed by level.'),
  })
  .meta({ id: 'StationBuilding' });
export type StationBuildingWithDefinition = z.infer<typeof StationBuildingWithDefinitionSchema>;

/** Response of `GET /api/stations/:stationId/buildings`. */
export const StationBuildingsResponseSchema = z.object({
  stationId: z.string(),
  buildings: z.array(StationBuildingWithDefinitionSchema),
  buildSlots: BuildSlotsSchema,
});
export type StationBuildingsResponse = z.infer<typeof StationBuildingsResponseSchema>;

/** At most this many waiting jobs per station queue and per research queue. */
export const QUEUE_LIMIT = 10;
