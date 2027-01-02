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
            coreProtectedFrom: z.number(),
            bomberDamage: z.number(),
            toughnessBase: z.number(),
            toughnessGrowth: z.number(),
            healSharePerHour: z.number(),
            pointDefenseShare: z.number(),
            repairFactor: z.number(),
          })
          .describe(
            'The integrity is the share of building levels above 1 that still stand, out of those at the highest level each building ever had, in percent and rounded down; the defense does not count. Bombers that survive a won attack take levels off the top of the building or station defense they aim at, bomberDamage each, times Siege Doctrine and Damage Control; Point Defense first shoots down pointDefenseShare of them, rounded up. A level withstands toughnessBase × toughnessGrowth^(level − 1), rounded. Leftover damage heals healSharePerHour of the level per hour. Levels a station had before cost repairFactor of the resources and take the full time. Buildings stop at level 1, except a Core whose station was below coreProtectedFrom before the hit or never had a building above level 1: damage that also beats its level 1 destroys the station.'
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
