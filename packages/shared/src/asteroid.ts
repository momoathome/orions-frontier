import { z } from 'zod';
import { ResourceKeySchema, ResourceMapSchema } from './resource.js';

export const AsteroidSizeSchema = z.enum(['small', 'medium', 'large', 'massive']);
export type AsteroidSize = z.infer<typeof AsteroidSizeSchema>;

/**
 * Miners work asteroids; salvagers recover everything else: battle debris and the wrecks the world
 * generates (freighters, station ruins and the megastructure, an ancient gate).
 */
export const AsteroidKindSchema = z.enum([
  'asteroid',
  'debris',
  'freighter',
  'ruin',
  'megastructure',
]);
export type AsteroidKind = z.infer<typeof AsteroidKindSchema>;

export const VeinTypeSchema = z.enum(['primary', 'secondary', 'trace']);
export type VeinType = z.infer<typeof VeinTypeSchema>;

export const AsteroidVeinSchema = z
  .object({
    id: z.string(),
    veinType: VeinTypeSchema,
    resourceKey: ResourceKeySchema,
    remainingAmount: z.number().describe('Resource units not yet committed to a mining cycle.'),
    initialAmount: z.number().describe('Generated reserve of this vein.'),
  })
  .meta({ id: 'AsteroidVein' });
export type AsteroidVein = z.infer<typeof AsteroidVeinSchema>;

const asteroidFields = {
  id: z.string(),
  x: z.number(),
  y: z.number(),
  chunkX: z.number(),
  chunkY: z.number(),
  size: AsteroidSizeSchema.describe('Size category determines the generated reserve range.'),
  kind: AsteroidKindSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
};
export type Asteroid = z.infer<z.ZodObject<typeof asteroidFields>>;

export const VisibleAsteroidSchema = z
  .object({
    id: z.string(),
    x: z.number(),
    y: z.number(),
    chunkX: z.number(),
    chunkY: z.number(),
    scanned: z
      .boolean()
      .describe(
        'False outside scanner coverage: position and size are known, the details are null.'
      ),
    size: AsteroidSizeSchema,
    kind: AsteroidKindSchema,
    primaryResourceKey: ResourceKeySchema.nullable().describe(
      'Primary vein resource, used for the map color.'
    ),
    remainingFraction: z
      .number()
      .nullable()
      .describe(
        'Remaining share of the generated reserve (0–1); the map shrinks mined-out asteroids.'
      ),
    createdAt: z.iso
      .datetime()
      .optional()
      .describe('Only for debris: the map holds it back while the battle that left it plays.'),
  })
  .meta({ id: 'VisibleAsteroid' });
export type VisibleAsteroid = z.infer<typeof VisibleAsteroidSchema>;

/** Nearest first; where the resource is the primary vein first, then nearest; or most left first. */
export const ResourceSearchSortSchema = z.enum(['nearest', 'primary', 'amount']);
export type ResourceSearchSort = z.infer<typeof ResourceSearchSortSchema>;

export const ResourceSearchHitSchema = z
  .object({
    id: z.string(),
    x: z.number(),
    y: z.number(),
    size: AsteroidSizeSchema,
    kind: AsteroidKindSchema,
    remainingAmount: z.number().describe('What is left of the searched resource.'),
    primary: z.boolean().describe('The searched resource is the primary vein.'),
  })
  .meta({ id: 'ResourceSearchHit' });
export type ResourceSearchHit = z.infer<typeof ResourceSearchHitSchema>;

export const ResourceSearchResponseSchema = z
  .object({
    hits: z.array(ResourceSearchHitSchema).describe('In the requested order.'),
    truncated: z.boolean().describe('More hits exist than the list holds.'),
  })
  .meta({ id: 'ResourceSearchResponse' });
export type ResourceSearchResponse = z.infer<typeof ResourceSearchResponseSchema>;

export const AsteroidDetailAssignmentSchema = z
  .object({
    id: z.string(),
    stationId: z
      .string()
      .nullable()
      .describe(
        "Null for other players' miners: their station stays as hidden as the scanner says."
      ),
    spacecraftKey: z.string(),
    spacecraftName: z.string(),
    spacecraftMiningRate: z.number().describe('Resource units per hour and ship.'),
    spacecraftCargo: z.number().describe('Cargo capacity per single spacecraft of this type.'),
    assignedAmount: z.number().describe("Ships; of other players' miners only those in flight."),
    waitingAmount: z
      .number()
      .describe(
        "Of `assignedAmount`: docked until the Dock has room for them in flight again. 0 for other players' miners."
      ),
    assignedAt: z.iso.datetime(),
    recallRequestedAt: z.iso.datetime().nullable(),
    recallRequestedAmount: z.number().describe('Ships.'),
    activeTrip: z
      .object({
        id: z.string(),
        purpose: z.enum(['mine', 'mining_return']),
        groupSize: z.number().describe('Number of spacecraft flying together on this trip.'),
        departedAt: z.iso.datetime(),
        arrivesAt: z.iso.datetime(),
        cargoManifest: ResourceMapSchema.nullable(),
      })
      .nullable(),
  })
  .meta({ id: 'AsteroidDetailAssignment' });
export type AsteroidDetailAssignment = z.infer<typeof AsteroidDetailAssignmentSchema>;

export const AsteroidDetailSchema = z
  .object({
    ...asteroidFields,
    scanned: z
      .boolean()
      .describe('False outside scanner coverage: veins stay unknown until own miners work it.'),
    veins: z.array(AsteroidVeinSchema),
    operationsVisible: z
      .boolean()
      .describe('Exact operations are visible only while the requesting player has ships here.'),
    assignments: z.array(AsteroidDetailAssignmentSchema),
    inTransit: z
      .record(z.string(), z.number())
      .describe('Resources claimed by mining groups and currently returning from this asteroid.'),
  })
  .meta({ id: 'AsteroidDetail' });
export type AsteroidDetail = z.infer<typeof AsteroidDetailSchema>;

export const StationMiningAssignmentSchema = z
  .object({
    id: z.string(),
    asteroidId: z.string(),
    asteroidX: z.number(),
    asteroidY: z.number(),
    asteroidSize: AsteroidSizeSchema,
    asteroidPrimaryResourceKey: z
      .string()
      .nullable()
      .describe('Null unless the asteroid is scanned; blind mining is allowed.'),
    asteroidRemainingAmount: z.number().nullable().describe('Null unless the asteroid is scanned.'),
    spacecraftKey: z.string(),
    spacecraftName: z.string(),
    spacecraftMiningRate: z.number(),
    assignedAmount: z.number(),
    waitingAmount: z
      .number()
      .describe('Of `assignedAmount`: docked until the Dock has room for them in flight again.'),
    assignedAt: z.iso.datetime(),
    status: z.enum(['traveling_to_asteroid', 'traveling_to_station']),
    recallRequestedAt: z.iso.datetime().nullable(),
    recallRequestedAmount: z.number(),
  })
  .meta({ id: 'StationMiningAssignment' });
export type StationMiningAssignment = z.infer<typeof StationMiningAssignmentSchema>;

/** Response of `GET /api/stations/:stationId/mining-assignments`. */
export const StationMiningAssignmentsResponseSchema = z.object({
  assignments: z.array(StationMiningAssignmentSchema),
});
export type StationMiningAssignmentsResponse = z.infer<
  typeof StationMiningAssignmentsResponseSchema
>;

/** A generated wreck for the admin wreck finder, discovered or not. */
export const AdminWreckSchema = z.object({
  kind: z.enum(['freighter', 'ruin', 'megastructure']),
  x: z.number(),
  y: z.number(),
  sectorX: z.number(),
  sectorY: z.number(),
  ring: z.number(),
  discovered: z.boolean(),
});
export type AdminWreck = z.infer<typeof AdminWreckSchema>;
