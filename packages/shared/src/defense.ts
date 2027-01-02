import { z } from 'zod';
import { RepairSchema, ResourceCostSchema } from './building.js';
import { RequirementBlockerSchema, RequirementsSchema } from './research.js';

export const defenseUpgradeKeys = [
  'armor_plating',
  'guardian_cannon',
  'defense_drones',
  'minefield',
] as const;

export const DefenseUpgradeKeySchema = z.enum(defenseUpgradeKeys);
export type DefenseUpgradeKey = z.infer<typeof DefenseUpgradeKeySchema>;
export type DefenseEffectType = 'defense_score';

export const DefenseUpgradeDefinitionSchema = z
  .object({
    key: DefenseUpgradeKeySchema,
    name: z.string(),
    description: z.string(),
    image: z.string().nullable(),
    baseBuildTime: z
      .number()
      .describe('Seconds for level 1; each level takes 1.4 times as long, before speed-ups.'),
    maxLevel: z.number(),
    requirements: RequirementsSchema,
  })
  .meta({ id: 'DefenseUpgradeDefinition' });
export type DefenseUpgradeDefinition = z.infer<typeof DefenseUpgradeDefinitionSchema>;

export type DefenseUpgradeCost = z.infer<typeof ResourceCostSchema>;

export const DefenseUpgradeEffectSchema = z
  .object({
    type: z.literal('defense_score'),
    value: z.number().describe('Defense power, without research.'),
  })
  .meta({ id: 'DefenseUpgradeEffect' });
export type DefenseUpgradeEffect = z.infer<typeof DefenseUpgradeEffectSchema>;

export const StationDefenseUpgradeWithDefinitionSchema = z
  .object({
    definition: DefenseUpgradeDefinitionSchema,
    level: z.number(),
    peakLevel: z.number().describe('The highest level it ever had on this station.'),
    repair: RepairSchema.nullable().describe('Set when the next level to order is a repair.'),
    upgradeEndsAt: z.iso.datetime().nullable(),
    isUpgrading: z.boolean(),
    effects: z.array(DefenseUpgradeEffectSchema),
    nextLevelEffects: z.array(DefenseUpgradeEffectSchema).nullable(),
    queuedLevel: z
      .number()
      .describe('Level once the running upgrade and the queued jobs are done.'),
    upgradeCosts: z
      .array(ResourceCostSchema)
      .describe('Cost of the next level to order, `queuedLevel + 1`.'),
    upgradeDurationSeconds: z.number().nullable(),
    blockers: z
      .array(RequirementBlockerSchema)
      .describe('Blocks the first level only; empty once unlocked.'),
  })
  .meta({ id: 'StationDefenseUpgrade' });
export type StationDefenseUpgradeWithDefinition = z.infer<
  typeof StationDefenseUpgradeWithDefinitionSchema
>;

/** What an attack would meet now, research applied; `total` is the battle's defense power. */
export const DefensePowerSchema = z
  .object({
    station: z.number(),
    ships: z.number(),
    allies: z.number(),
    total: z.number(),
  })
  .meta({ id: 'DefensePower' });
export type DefensePower = z.infer<typeof DefensePowerSchema>;

/** Response of `GET /api/stations/:stationId/defense`. */
export const StationDefenseResponseSchema = z.object({
  stationId: z.string(),
  upgrades: z.array(StationDefenseUpgradeWithDefinitionSchema),
  power: DefensePowerSchema,
  damage: z
    .number()
    .describe('Leftover of bomber hits on all upgrades together, rounded up; heals over time.'),
  toughness: z.number().describe('Damage that takes a level off the highest upgrade.'),
});
export type StationDefenseResponse = z.infer<typeof StationDefenseResponseSchema>;
