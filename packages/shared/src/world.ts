import { z } from 'zod';
import { AsteroidSizeSchema, VisibleAsteroidSchema } from './asteroid.js';
import { buildingKeys } from './building.js';
import { defenseUpgradeKeys } from './defense.js';
import { ResourceMapSchema } from './resource.js';
import { MovementRoleSchema, SpacecraftRoleSchema } from './station-spacecraft.js';

export const StationVisualTierSchema = z.literal([0, 1, 2, 3]);
export type StationVisualTier = z.infer<typeof StationVisualTierSchema>;

export const OwnerTypeSchema = z.enum(['player', 'bot']);
export type OwnerType = z.infer<typeof OwnerTypeSchema>;

export const StationVisualProfileSchema = z
  .object({
    scaleTier: StationVisualTierSchema,
    modules: z.record(z.enum(buildingKeys), StationVisualTierSchema),
    defense: z.record(z.enum(defenseUpgradeKeys), StationVisualTierSchema),
    traffic: z.object({
      civilian: StationVisualTierSchema,
      military: StationVisualTierSchema,
    }),
  })
  .meta({ id: 'StationVisualProfile' });
export type StationVisualProfile = z.infer<typeof StationVisualProfileSchema>;

export const VisibleStationSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    x: z.number(),
    y: z.number(),
    chunkX: z.number(),
    chunkY: z.number(),
    ownerType: OwnerTypeSchema,
    ownerId: z.string(),
    ownerName: z.string(),
    allianceTag: z.string().nullable().describe("Tag of the owner's alliance; null without one."),
    isOwn: z.boolean(),
    scanned: z
      .boolean()
      .describe('False outside scanner coverage: the visual profile is a neutral placeholder.'),
    visualProfile: StationVisualProfileSchema,
    integrity: z
      .number()
      .nullable()
      .describe(
        'Exact for own stations, rounded up to a quarter when scanned, null outside coverage.'
      ),
  })
  .meta({ id: 'VisibleStation' });
export type VisibleStation = z.infer<typeof VisibleStationSchema>;

/** One scanner circle the viewer sees through: an own station's or, via the alliance radar, a member's. */
export const ScannerCircleSchema = z
  .object({
    stationId: z.string(),
    x: z.number(),
    y: z.number(),
    range: z.number().describe('Scanner range in world units, with the owner’s Sensor Arrays.'),
    own: z.boolean().describe('False for an alliance member’s station.'),
  })
  .meta({ id: 'ScannerCircle' });
export type ScannerCircle = z.infer<typeof ScannerCircleSchema>;

export const InfluenceBreakdownSchema = z
  .object({
    buildings: z.number(),
    research: z.number(),
    defense: z.number(),
    fleet: z.number(),
    total: z.number(),
  })
  .meta({
    id: 'InfluenceBreakdown',
    description: 'Influence points per investment category; `total` is their sum.',
  });
export type InfluenceBreakdown = z.infer<typeof InfluenceBreakdownSchema>;

export const RankingEntrySchema = z
  .object({
    rank: z.number(),
    userId: z.string(),
    username: z.string(),
    allianceTag: z.string().nullable(),
    ownerType: OwnerTypeSchema,
    stationCount: z.number(),
    x: z.number().describe('Oldest standing station; public like any foreign station position.'),
    y: z.number(),
    influence: z
      .number()
      .describe('Total Influence; how others split it across categories stays private.'),
  })
  .meta({
    id: 'RankingEntry',
    description: 'One row of the server-wide ranking; public data only.',
  });
export type RankingEntry = z.infer<typeof RankingEntrySchema>;

/** Whose ranking: everyone's, or the players or the bots among themselves. */
export const RankingOwnersSchema = z.enum(['all', 'players', 'bots']);
export type RankingOwners = z.infer<typeof RankingOwnersSchema>;

export const AllianceRankingEntrySchema = z
  .object({
    rank: z.number(),
    allianceId: z.string(),
    tag: z.string(),
    name: z.string(),
    ownerType: OwnerTypeSchema.describe('Alliances consist of players or of bots, never of both.'),
    members: z.number().describe('Members with at least one station.'),
    influence: z.number().describe("Sum of the members' Influence; the ranking sorts by it."),
    averageInfluence: z.number(),
  })
  .meta({ id: 'AllianceRankingEntry', description: 'One alliance in the alliance ranking.' });
export type AllianceRankingEntry = z.infer<typeof AllianceRankingEntrySchema>;

export const RankingSchema = z
  .object({
    top: z.array(RankingEntrySchema),
    alliances: z
      .array(AllianceRankingEntrySchema)
      .describe('Top alliances by the same Influence, summed per alliance.'),
    me: RankingEntrySchema.extend({ breakdown: InfluenceBreakdownSchema })
      .nullable()
      .describe(
        "The requesting player's own row with its breakdown; null until they found a station, and in the ranking of the bots."
      ),
    myAlliance: z
      .object({
        entry: AllianceRankingEntrySchema.describe(
          'The alliance row, ranked among the listed alliances.'
        ),
        members: z
          .array(RankingEntrySchema)
          .describe('Members with a station, by Influence, with their rank.'),
      })
      .nullable()
      .describe("The requester's alliance; null without one or while no member has a station."),
    totalPlayers: z.number(),
  })
  .meta({ id: 'Ranking' });
export type Ranking = z.infer<typeof RankingSchema>;

export const WorldTripPurposeSchema = z.enum([
  'mine',
  'mining_return',
  'combat',
  'combat_return',
  'expedition',
  'colonization',
  'relocate',
  'support',
  'support_return',
  'transport',
  'transport_return',
]);
export type WorldTripPurpose = z.infer<typeof WorldTripPurposeSchema>;

export const TripEndpointTypeSchema = z.enum(['station', 'asteroid']);
export type TripEndpointType = z.infer<typeof TripEndpointTypeSchema>;

export const UserTripSchema = z
  .object({
    id: z.string(),
    groupSize: z.number().describe('Number of spacecraft flying together on this trip.'),
    fromType: TripEndpointTypeSchema,
    fromId: z.string(),
    toType: TripEndpointTypeSchema,
    toId: z.string(),
    departedAt: z.iso.datetime(),
    arrivesAt: z.iso.datetime(),
    purpose: WorldTripPurposeSchema,
    cargoManifest: ResourceMapSchema.nullable(),
    spacecraft: z
      .object({
        role: SpacecraftRoleSchema,
        speed: z.number().describe('A ship covers speed × 80 world units per hour.'),
        cargo: z.number().describe('Resource units per ship.'),
        name: z.string(),
        image: z.string(),
      })
      .nullable(),
  })
  .meta({ id: 'UserTrip', description: "A traveling trip of one of the player's own stations." });
export type UserTrip = z.infer<typeof UserTripSchema>;

export const FleetFormationSchema = z
  .object({
    light: z.number(),
    capital: z.number().describe('Ships that need Capital Hulls.'),
  })
  .meta({ id: 'FleetFormation', description: 'Ships of a fleet by hull class.' });
export type FleetFormation = z.infer<typeof FleetFormationSchema>;

const FleetShipsSchema = z.record(z.string(), z.number());

export const FleetSizeClassSchema = z
  .enum(['small', 'medium', 'large', 'huge'])
  .describe('Fewer than 10, 10–49, 50–149 or 150 and more ships.');
export type FleetSizeClass = z.infer<typeof FleetSizeClassSchema>;

export const OwnWorldTripSchema = z
  .object({
    kind: z.literal('own_trip'),
    id: z.string(),
    fromX: z.number(),
    fromY: z.number(),
    toX: z.number(),
    toY: z.number(),
    departedAt: z.iso.datetime(),
    arrivesAt: z.iso.datetime(),
    purpose: WorldTripPurposeSchema,
    groupSize: z.number().describe('Number of spacecraft flying together on this trip.'),
    warp: z.boolean().describe('Flies at warp speed.'),
    miningStartedAt: z.iso
      .datetime()
      .optional()
      .describe('Start of the mining phase; only set on mining_return trips.'),
    ownerType: OwnerTypeSchema,
    spacecraft: z.object({
      name: z.string(),
      image: z.string().nullable(),
      role: MovementRoleSchema,
    }),
    formation: FleetFormationSchema.optional().describe(
      'Only on fleet legs: attacks, returns and garrison flights.'
    ),
    fleet: FleetShipsSchema.optional().describe('Ships per spacecraft key, with `formation`.'),
  })
  .meta({ id: 'OwnWorldTrip' });
export type OwnWorldTrip = z.infer<typeof OwnWorldTripSchema>;

export const RadarContactSchema = z
  .object({
    kind: z.literal('radar_contact'),
    id: z.string(),
    x: z.number(),
    y: z.number(),
    observedAt: z.iso.datetime(),
    velocityX: z.number().describe('World units per second.'),
    velocityY: z.number().describe('World units per second.'),
    signature: MovementRoleSchema.nullable().describe(
      'Null outside scanner coverage: an anonymous contact, civil or military.'
    ),
    sizeClass: FleetSizeClassSchema.optional().describe(
      'A fleet leg inside scanner coverage: how big it is, roughly.'
    ),
    formation: FleetFormationSchema.optional().describe(
      "An attack on the viewer's station, with the viewer's Signature Analysis."
    ),
    fleet: FleetShipsSchema.optional().describe('Ships per spacecraft key, with `formation`.'),
  })
  .meta({ id: 'RadarContact' });
export type RadarContact = z.infer<typeof RadarContactSchema>;

export const VisibleWorldMovementSchema = z
  .discriminatedUnion('kind', [OwnWorldTripSchema, RadarContactSchema])
  .meta({ id: 'VisibleWorldMovement' });
export type VisibleWorldMovement = z.infer<typeof VisibleWorldMovementSchema>;

export const SlotViewSchema = z
  .object({
    id: z.string(),
    sectorX: z.number(),
    sectorY: z.number(),
    x: z.number(),
    y: z.number(),
    state: z.enum(['free', 'reserved', 'occupied']),
    station: z
      .object({ name: z.string(), ownerType: OwnerTypeSchema })
      .nullable()
      .describe('Public station data on an occupied slot.'),
  })
  .meta({
    id: 'SlotView',
    description: 'A station slot on the map; reservations show no mission or owner.',
  });
export type SlotView = z.infer<typeof SlotViewSchema>;

export const SectorSizeSchema = z.object({ width: z.number(), height: z.number() });

export const SlotMapResponseSchema = z
  .object({
    sectorSize: SectorSizeSchema,
    sectors: z.array(z.object({ sectorX: z.number(), sectorY: z.number() })),
    slots: z.array(SlotViewSchema),
    asteroids: z
      .array(z.object({ x: z.number(), y: z.number(), size: AsteroidSizeSchema }))
      .describe('Positions and sizes only, as outside scanner coverage.'),
    preselectedSlotId: z.string().nullable().describe('The free slot nearest the world center.'),
  })
  .meta({ id: 'SlotMapResponse', description: 'What everyone sees, without scanner details.' });
export type SlotMapResponse = z.infer<typeof SlotMapResponseSchema>;

export const WorldChunkResponseSchema = z.object({
  asteroids: z.array(VisibleAsteroidSchema),
  stations: z.array(VisibleStationSchema),
});
export type WorldChunkResponse = z.infer<typeof WorldChunkResponseSchema>;
