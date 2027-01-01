import { z } from 'zod';
import { ResourceMapSchema } from './resource.js';
import { SectorSizeSchema, SlotViewSchema } from './world.js';

export const WorldMissionTypeSchema = z.enum(['expedition', 'colonization']);
export type WorldMissionType = z.infer<typeof WorldMissionTypeSchema>;
export const WorldMissionStatusSchema = z.enum(['traveling', 'arrived', 'cancelled']);
export type WorldMissionStatus = z.infer<typeof WorldMissionStatusSchema>;

export const WorldMissionSchema = z
  .object({
    id: z.string(),
    originStationId: z.string(),
    missionType: WorldMissionTypeSchema,
    targetSectorX: z.number(),
    targetSectorY: z.number(),
    targetX: z.number().nullable(),
    targetY: z.number().nullable(),
    colonyName: z.string().nullable(),
    cargo: ResourceMapSchema.nullable().describe('What a settler carries; null for an expedition.'),
    spacecraftName: z.string(),
    departedAt: z.iso.datetime(),
    arrivesAt: z.iso.datetime(),
    status: WorldMissionStatusSchema,
  })
  .meta({ id: 'WorldMission' });
export type WorldMission = z.infer<typeof WorldMissionSchema>;

export const FrontierTargetSchema = z
  .object({
    sectorX: z.number(),
    sectorY: z.number(),
    x: z.number(),
    y: z.number(),
    distance: z.number().describe('World units.'),
    travelHours: z.number().nullable(),
  })
  .meta({ id: 'FrontierTarget' });
export type FrontierTarget = z.infer<typeof FrontierTargetSchema>;

const frontierFields = {
  targets: z.array(FrontierTargetSchema),
  expeditions: z.object({
    active: z.number(),
    canExplore: z.boolean(),
    price: z
      .object({
        costs: ResourceMapSchema,
        factor: z.number().describe('Times the base price.'),
        halvesAt: z.iso.datetime().nullable().describe('Null at the base price.'),
      })
      .describe("The next drone's price: each launch doubles it, every 48 hours halve it."),
  }),
  colonization: z
    .object({ stations: z.number(), limit: z.number() })
    .describe('`stations` counts own stations plus colonization missions under way.'),
};

export const FrontierResponseSchema = z.object(frontierFields).meta({
  id: 'FrontierResponse',
  description: 'Targets plus the expedition gate and the colony limit.',
});
export type FrontierResponse = z.infer<typeof FrontierResponseSchema>;

export const SectorSlotSchema = SlotViewSchema.extend({
  distance: z.number().describe('World units.'),
  travelHours: z.number(),
  blockedBy: z
    .enum(['station', 'settler'])
    .nullable()
    .describe('Your own station, or settler on its way, in the sector: one per player and sector.'),
}).meta({
  id: 'SectorSlot',
  description: "A slot on the sector map with the settler's travel time from the viewing station.",
});
export type SectorSlot = z.infer<typeof SectorSlotSchema>;

export const StarClassSchema = z.enum(['red', 'orange', 'yellow', 'white', 'blue']);
export type StarClass = z.infer<typeof StarClassSchema>;

export const SectorFeaturesSchema = z
  .object({
    star: z
      .object({ x: z.number(), y: z.number(), starClass: StarClassSchema, radius: z.number() })
      .optional()
      .describe('One sector per 2×2 block has a star; absent elsewhere and on older sectors.'),
  })
  .meta({ id: 'SectorFeatures', description: 'Public scenery of a sector, no game effect.' });
export type SectorFeatures = z.infer<typeof SectorFeaturesSchema>;

export const SectorMapResponseSchema = z
  .object({
    ...frontierFields,
    sectorSize: SectorSizeSchema,
    sectors: z.array(
      z.object({ sectorX: z.number(), sectorY: z.number(), features: SectorFeaturesSchema })
    ),
    slots: z.array(SectorSlotSchema).describe('Without Colony Logistics only occupied slots.'),
  })
  .meta({
    id: 'SectorMapResponse',
    description: 'Sectors, their slots and the frontier ring, plus the mission limits.',
  });
export type SectorMapResponse = z.infer<typeof SectorMapResponseSchema>;

export interface KnownSector extends FrontierTarget {
  id: string;
  hasOwnStation: boolean;
}
