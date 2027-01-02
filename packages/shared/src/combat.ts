import { z } from 'zod';
import { buildingKeys } from './building.js';
import { FleetSizeClassSchema } from './world.js';

const ShipCountsSchema = z.record(z.string(), z.number());

/** What the bombers of an attack aim at; `station_defense` is all four upgrades together. */
export const bombTargets = ['station_defense', ...buildingKeys] as const;
export const BombTargetSchema = z.enum(bombTargets);
export type BombTarget = z.infer<typeof BombTargetSchema>;
/** Bombers sent without a target. */
export const DEFAULT_BOMB_TARGET: BombTarget = 'station_defense';

const LevelChangeSchema = z.object({ from: z.number(), to: z.number() });
/** Levels before and after a hit, per building or defense upgrade that lost any. */
export const LostLevelsSchema = z.record(z.string(), LevelChangeSchema);
export type LostLevels = z.infer<typeof LostLevelsSchema>;

export const CombatScoutingSchema = z
  .object({
    stationDefense: z
      .number()
      .describe("Station defense the wave faced, with the defender's research."),
    dockedShips: ShipCountsSchema.describe('Docked ships per spacecraft key before the battle.'),
    shipDefense: ShipCountsSchema.optional().describe(
      'Defense the docked ships of each spacecraft key brought together, research included; missing in older reports.'
    ),
  })
  .meta({
    id: 'CombatScouting',
    description: 'What surviving attackers saw at the target when the wave hit.',
  });
export type CombatScouting = z.infer<typeof CombatScoutingSchema>;

export const CombatPartySchema = z
  .object({
    userName: z.string(),
    allianceTag: z.string().nullable(),
    stationName: z.string(),
    x: z.number(),
    y: z.number(),
  })
  .meta({ id: 'CombatParty', description: 'One side of a combat as the report names it.' });
export type CombatParty = z.infer<typeof CombatPartySchema>;

export const CombatReportSchema = z
  .object({
    id: z.string(),
    attackerStationId: z.string(),
    defenderStationId: z.string(),
    attackerUserId: z.string(),
    defenderUserId: z.string(),
    side: z
      .enum(['attacker', 'defender'])
      .describe(
        "Whose view the report shows: the viewer's own side, or the side of their ally for a shared report."
      ),
    attackerFleet: ShipCountsSchema.nullable().describe(
      'Sent fleet; null for the defender while the attack is still incoming.'
    ),
    attackerAmount: z.number().nullable(),
    attackerShipAttack: ShipCountsSchema.nullable().describe(
      'Attack the sent ships of each spacecraft key brought together, research included; null before the battle and for older reports.'
    ),
    attacker: CombatPartySchema.nullable().describe(
      'Null for the defender until the battle, like the fleet; Signature Analysis reveals it early.'
    ),
    defender: CombatPartySchema,
    attackerLosses: z.number(),
    defenderLosses: z.number(),
    attackerShipLosses: ShipCountsSchema.nullable().describe(
      'Destroyed ships per spacecraft key; null before the battle.'
    ),
    defenderShipLosses: ShipCountsSchema.nullable().describe(
      'Null before the battle, for older reports, and for an attacker whose wave was wiped out.'
    ),
    winner: z.enum(['attacker', 'defender']).nullable(),
    loot: z.record(z.string(), z.number()),
    bombersShotDown: z
      .number()
      .describe(
        'Bombers that Point Defense shot down after the won battle, before they hit; part of the losses.'
      ),
    targetHit: z.boolean().describe('Bombers survived and came through to the target.'),
    integrityDamage: z
      .number()
      .nullable()
      .describe('Integrity the lost levels cost; null for the attacker.'),
    defenderIntegrity: z
      .number()
      .nullable()
      .describe(
        "The defender's integrity afterwards; the attacker sees it only after a hit, rounded up to a quarter."
      ),
    coreProtected: z
      .boolean()
      .nullable()
      .describe(
        'Whether the integrity still protects the Core after the hit; null without one and for older reports.'
      ),
    stationDestroyed: z.boolean(),
    bombTarget: BombTargetSchema.nullable().describe(
      'What the bombers aimed at. Null without bombers, for attacks from before targets existed, and for the defender until the battle.'
    ),
    levelsLost: z.number().describe('Levels the target lost, all defense upgrades together.'),
    buildingDamage: z
      .object({
        levels: LostLevelsSchema,
        leftover: z.number().describe('Damage that stayed on the target right after the hit.'),
      })
      .nullable()
      .describe('For the defender only, after a hit on a building or the station defense.'),
    scouting: CombatScoutingSchema.nullable().describe(
      'Null without a battle; for the attacker also when no ship survived to report back.'
    ),
    status: z.enum(['traveling', 'returning', 'resolved']),
    arrivesAt: z.iso.datetime().describe('Arrival of the attack at the defender.'),
    createdAt: z.iso.datetime(),
    resolvedAt: z.iso.datetime().nullable(),
    returnTripId: z
      .string()
      .nullable()
      .describe("The survivors' flight home; the map holds it back while the battle plays."),
  })
  .meta({ id: 'CombatReport' });
export type CombatReport = z.infer<typeof CombatReportSchema>;

const RangeSchema = z.object({ min: z.number(), max: z.number() });

const BattleForceSchema = z.object({
  before: FleetSizeClassSchema.nullable().describe('Null: no ship took part.'),
  after: FleetSizeClassSchema.nullable().describe('Null: no ship is left.'),
});

export const VisibleCombatReportSchema = z
  .object({ kind: z.literal('report'), report: CombatReportSchema })
  .meta({ id: 'VisibleCombatReport' });

export const CombatContactSchema = z
  .object({
    kind: z.literal('contact'),
    id: z.string(),
    stationId: z.string().describe('The attacked station, which the map lists there anyway.'),
    x: z.number(),
    y: z.number(),
    arrivesAt: z.iso.datetime(),
    returnTripId: z
      .string()
      .nullable()
      .describe(
        'As in the report. A scanner on the station sees that fleet leave under the same id anyway.'
      ),
    bearing: z
      .number()
      .describe(
        'Radians from the station to where the attackers came from, in steps of 45°: the scanner showed them fly in, but this must not point at their home.'
      ),
    winner: z.enum(['attacker', 'defender']),
    stationDestroyed: z.boolean(),
    attackers: BattleForceSchema,
    defenders: BattleForceSchema,
  })
  .meta({ id: 'CombatContact', description: 'A foreign combat inside scanner range, anonymous.' });
export type CombatContact = z.infer<typeof CombatContactSchema>;

export const VisibleCombatSchema = z
  .discriminatedUnion('kind', [VisibleCombatReportSchema, CombatContactSchema])
  .meta({ id: 'VisibleCombat' });
export type VisibleCombat = z.infer<typeof VisibleCombatSchema>;

export const AttackForecastSchema = z
  .object({
    winChance: z
      .enum(['high', 'medium', 'low'])
      .describe("Against the scanner's upper estimate of the target's station defense."),
    loot: z
      .record(z.string(), RangeSchema)
      .describe(
        'Expected loot per resource if the attack wins, as a coarse range; empty if it loses.'
      ),
    basis: z
      .enum(['scanner', 'last_report'])
      .describe(
        "`last_report`: outside the scanner, from the user's newest combat report on the target."
      ),
    siege: z
      .object({
        levelsLost: RangeSchema,
        bombersPerLevel: RangeSchema.nullable().describe(
          'Bombers that take the next level; null when the target has no level to lose.'
        ),
        destroysStation: z
          .enum(['no', 'possible', 'certain'])
          .describe('Only an unprotected Core as the target can fall with its station.'),
      })
      .nullable()
      .describe(
        'What the bombers would do if the attack wins, over every level the scanned tiers allow, with and without Damage Control and Point Defense. Earlier damage can add a level. Null without bombers, outside the scanner or if the attack loses.'
      ),
  })
  .meta({
    id: 'AttackForecast',
    description: 'Before an attack: what the own scanner lets the server predict about the fight.',
  });
export type AttackForecast = z.infer<typeof AttackForecastSchema>;

export const GarrisonSchema = z
  .object({
    id: z.string(),
    ownerUserId: z.string(),
    ownerName: z.string(),
    homeStationId: z.string(),
    hostStationId: z.string(),
    hostUserId: z.string(),
    hostName: z.string(),
    hostStationName: z.string(),
    fleet: ShipCountsSchema,
    status: z.enum(['outbound', 'stationed', 'returning']),
    departedAt: z.iso
      .datetime()
      .nullable()
      .describe('Start of the current flight; null while stationed.'),
    arrivesAt: z.iso
      .datetime()
      .nullable()
      .describe('End of the current flight; null while stationed.'),
  })
  .meta({
    id: 'Garrison',
    description:
      "Ships defending another own or an allied station. They count for their owner and fight with the owner's research.",
  });
export type Garrison = z.infer<typeof GarrisonSchema>;
