import { z } from 'zod';
import { BuildingDefinitionSchema, BuildingEffectSchema, ResourceCostSchema } from './building.js';
import { DefenseUpgradeDefinitionSchema, DefenseUpgradeEffectSchema } from './defense.js';
import { RequirementsSchema, ResearchDefinitionSchema } from './research.js';
import { ResourceKeySchema } from './resource.js';
import { SpacecraftDefinitionSchema } from './station-spacecraft.js';

const levelSchema = z.object({
  level: z.number(),
  costs: z.array(ResourceCostSchema).describe('For this level alone, without discounts.'),
});
const seconds = z.number().describe('Without any speed-up from buildings or research.');

/** Response of `GET /api/game-data`: the balancing as it is now, nothing about any player. */
export const GameDataSchema = z
  .object({
    resources: z.array(z.object({ key: ResourceKeySchema, name: z.string() })),
    buildings: z.array(
      BuildingDefinitionSchema.extend({
        levels: z
          .array(
            levelSchema.extend({
              durationSeconds: seconds.nullable(),
              effects: z.array(BuildingEffectSchema).describe('The total at this level.'),
              unlocks: z.array(z.string()).describe('Names of what this level opens.'),
            })
          )
          .describe('A new station has level 1 for free: no costs, `durationSeconds` null.'),
      })
    ),
    defenses: z.array(
      DefenseUpgradeDefinitionSchema.extend({
        levels: z.array(
          levelSchema.extend({
            durationSeconds: seconds,
            effects: z.array(DefenseUpgradeEffectSchema).describe('The total at this level.'),
          })
        ),
      })
    ),
    research: z.array(
      ResearchDefinitionSchema.extend({
        levels: z.array(
          levelSchema.extend({
            durationSeconds: seconds,
            effect: z
              .number()
              .nullable()
              .describe('The total at this level, in the unit `effect.format` names.'),
            requirements: RequirementsSchema.describe(
              'Everything this level needs, tier gate included. The highest Laboratory must also be at least at this level.'
            ),
          })
        ),
      })
    ),
    ships: z.array(
      SpacecraftDefinitionSchema.extend({
        costs: z.array(ResourceCostSchema),
        requirements: RequirementsSchema,
      })
    ),
    formulas: z
      .object({
        travel: z
          .object({ speedFactor: z.number() })
          .describe('Hours = distance ÷ (speed × speedFactor); the slowest ship sets the speed.'),
        warp: z
          .object({ speed: z.number(), hydrogeniumPerCrewPer1000: z.number() })
          .describe(
            'Flies `speed` times as fast. Hydrogenium = legs × distance × crew × hydrogeniumPerCrewPer1000 ÷ 1000, rounded up.'
          ),
        duration: z
          .object({ minFactor: z.number() })
          .describe(
            'Upgrades and ships: time × max(minFactor, 1 − percent ÷ 100), with the percentages of building and research added up.'
          ),
        laboratory: z
          .object({
            percentPerLevel: z.number(),
            maxPercent: z.number(),
            extraSlotLevel: z.number(),
          })
          .describe(
            'Off research time: percentPerLevel for each level above 1 of the highest Laboratory, half of it for every other one, together at most maxPercent. Every other Laboratory from extraSlotLevel adds a research slot.'
          ),
        combat: z
          .object({
            lossExponent: z.number(),
            lootShare: z.number(),
            shipDebrisShare: z.number(),
            stationDebrisShare: z.number(),
          })
          .describe(
            'The stronger side wins and loses (weaker ÷ stronger)^lossExponent of each ship type, rounded down; the weaker side loses every ship. Loot is a share of each unprotected resource, split in proportion when cargo is short; debris is a share of the costs.'
          ),
        integrity: z
          .object({
            base: z.number(),
            bomberDamage: z.number(),
            toughnessBase: z.number(),
            toughnessGrowth: z.number(),
            healSharePerHour: z.number(),
            braceBase: z.number(),
            braceMin: z.number(),
            braceMax: z.number(),
            sideHitShare: z.number(),
            repairFactor: z.number(),
          })
          .describe(
            'A level withstands toughnessBase × toughnessGrowth^(level − 1), rounded; the hull is that sum over all seven buildings. A won attack takes min(brace, surviving bombers × bomberDamage ÷ hull × 100) off the integrity, with brace = braceBase − average building level between braceMin and braceMax; Siege Doctrine and Damage Control multiply that result, rounded, at least 1. Aimed at a building or the station defense, the same damage takes levels from the top and the integrity loses sideHitShare of a direct hit. Leftover damage heals healSharePerHour of the level per hour. Levels a station had before cost repairFactor of the resources and time. A station regains 1 integrity per hour.'
          ),
        protection: z
          .object({ hours: z.number() })
          .describe('How long new players cannot be attacked, unless they attack someone.'),
        influence: z
          .object({ resourcesPerPoint: z.number(), fleetShare: z.number() })
          .describe(
            'One point per resourcesPerPoint spent on buildings, defense and research; ships count fleetShare of their costs.'
          ),
      })
      .describe(
        'The constants behind the formulas; percentages from research apply first, unless a formula says otherwise.'
      ),
  })
  .meta({
    id: 'GameData',
    description:
      'Costs, times, effects and requirements of everything that can be built or researched. `image` is a path on https://orionsfrontier.com.',
  });
export type GameData = z.infer<typeof GameDataSchema>;
