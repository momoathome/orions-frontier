import { z } from 'zod';
import { ResourceCostSchema } from './building.js';
import { RequirementBlockerSchema, RequirementsSchema } from './research.js';

export const SpacecraftRoleSchema = z.enum([
  'fighter',
  'bomber',
  'miner',
  'salvager',
  'colony',
  'transport',
]);
export type SpacecraftRole = z.infer<typeof SpacecraftRoleSchema>;

/** What can fly across the map: a ship, or the Voyager drone of an expedition. */
export const MovementRoleSchema = z.enum([...SpacecraftRoleSchema.options, 'drone']);
export type MovementRole = z.infer<typeof MovementRoleSchema>;

export const SpacecraftDefinitionSchema = z
  .object({
    key: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    role: SpacecraftRoleSchema,
    image: z.string().nullable(),
    attack: z.number(),
    defense: z.number(),
    cargo: z.number(),
    speed: z.number(),
    miningRate: z.number(),
    buildTime: z.number(),
    crew: z.number().describe('Hangar crew places occupied by one spacecraft.'),
  })
  .meta({ id: 'SpacecraftDefinition' });
export type SpacecraftDefinition = z.infer<typeof SpacecraftDefinitionSchema>;

export type SpacecraftDefinitionCost = z.infer<typeof ResourceCostSchema>;

export const SpacecraftBuildOrderSchema = z
  .object({
    id: z.string(),
    amount: z.number(),
    startedAt: z.iso
      .datetime()
      .describe('When its production slot reaches it; later than now while it waits.'),
    endsAt: z.iso.datetime(),
  })
  .meta({ id: 'SpacecraftBuildOrder' });
export type SpacecraftBuildOrder = z.infer<typeof SpacecraftBuildOrderSchema>;

export const StationSpacecraftWithDefinitionSchema = z
  .object({
    definition: SpacecraftDefinitionSchema.extend({
      costs: z.array(ResourceCostSchema),
      requirements: RequirementsSchema,
    }),
    blockers: z.array(RequirementBlockerSchema).describe('Empty when the station can build it.'),
    amount: z.number(),
    lockedAmount: z.number(),
    buildOrders: z.array(SpacecraftBuildOrderSchema),
  })
  .meta({ id: 'StationSpacecraft' });
export type StationSpacecraftWithDefinition = z.infer<typeof StationSpacecraftWithDefinitionSchema>;

/** Response of `GET /api/stations/:stationId/spacecrafts`. */
export const StationSpacecraftsResponseSchema = z.object({
  stationId: z.string(),
  spacecrafts: z.array(StationSpacecraftWithDefinitionSchema),
  hangar: z.object({ capacity: z.number(), used: z.number() }),
  productionSlots: z.number().describe('Ships the shipyard builds at the same time.'),
  buildTimeFactor: z
    .number()
    .describe('Factor on build times from the Shipyard bonus and Fabrication Lines.'),
});
export type StationSpacecraftsResponse = z.infer<typeof StationSpacecraftsResponseSchema>;
