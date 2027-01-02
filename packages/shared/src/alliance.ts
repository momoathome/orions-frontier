import { z } from 'zod';

export const allianceRoles = ['founder', 'officer', 'member'] as const;
export const AllianceRoleSchema = z.enum(allianceRoles);
export type AllianceRole = z.infer<typeof AllianceRoleSchema>;

export const allianceRequestKinds = ['application', 'invitation'] as const;
export const AllianceRequestKindSchema = z.enum(allianceRequestKinds);
export type AllianceRequestKind = z.infer<typeof AllianceRequestKindSchema>;

export const AllianceSummarySchema = z
  .object({
    id: z.string(),
    tag: z.string(),
    name: z.string(),
    memberCount: z.number(),
    bots: z.boolean().describe('An alliance of bots: it takes no players and makes no pacts.'),
  })
  .meta({ id: 'AllianceSummary', description: 'One alliance in the public list.' });
export type AllianceSummary = z.infer<typeof AllianceSummarySchema>;

export const AllianceMemberSchema = z
  .object({
    userId: z.string(),
    username: z.string(),
    role: AllianceRoleSchema,
    joinedAt: z.iso.datetime(),
  })
  .meta({ id: 'AllianceMember' });
export type AllianceMember = z.infer<typeof AllianceMemberSchema>;

export const AllianceProfileSchema = z
  .object({
    id: z.string(),
    tag: z.string(),
    name: z.string(),
    description: z.string(),
    createdAt: z.iso.datetime(),
    maxMembers: z.number().nullable().describe('Null when the server has no member limit.'),
    bots: z.boolean().describe('An alliance of bots: it takes no players and makes no pacts.'),
    members: z.array(AllianceMemberSchema).describe('Founder first, then officers, then members.'),
  })
  .meta({ id: 'AllianceProfile', description: 'Public alliance profile.' });
export type AllianceProfile = z.infer<typeof AllianceProfileSchema>;

export const AllianceRequestSchema = z
  .object({
    id: z.string(),
    kind: AllianceRequestKindSchema,
    allianceId: z.string(),
    allianceTag: z.string(),
    allianceName: z.string(),
    userId: z.string(),
    username: z.string(),
    message: z.string(),
    createdAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
  })
  .meta({
    id: 'AllianceRequest',
    description: 'An open application of a player or invitation by an alliance.',
  });
export type AllianceRequest = z.infer<typeof AllianceRequestSchema>;

export const MyAllianceSchema = z
  .object({
    alliance: AllianceProfileSchema.nullable(),
    role: AllianceRoleSchema.nullable(),
    requests: z
      .array(AllianceRequestSchema)
      .describe(
        "Open requests the player may act on: their own applications and invitations, plus the alliance's when founder or officer."
      ),
    joinBlockedUntil: z.iso
      .datetime()
      .nullable()
      .describe('End of the cooldown after leaving or being removed; null when free to join.'),
  })
  .meta({ id: 'MyAlliance', description: "The requesting player's alliance state." });
export type MyAlliance = z.infer<typeof MyAllianceSchema>;

export const AlliancePostSchema = z
  .object({
    id: z.string(),
    userId: z.string(),
    username: z.string(),
    body: z.string(),
    circular: z.boolean().describe('Also sent to every member as a logbook entry.'),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'AlliancePost', description: 'One post on the alliance board, members only.' });
export type AlliancePost = z.infer<typeof AlliancePostSchema>;

export const allianceRelationKinds = ['ally', 'nap', 'war'] as const;
export const AllianceRelationKindSchema = z.enum(allianceRelationKinds);
export type AllianceRelationKind = z.infer<typeof AllianceRelationKindSchema>;

const WarSideSchema = z.object({
  shipsDestroyed: z.number().int(),
  integrityDamage: z.number().int(),
  stationsDestroyed: z.number().int(),
});

export const AllianceRelationSchema = z
  .object({
    id: z.string(),
    allianceId: z.string().describe('The other alliance.'),
    tag: z.string(),
    name: z.string(),
    kind: AllianceRelationKindSchema,
    status: z.enum(['proposed', 'active']),
    proposedByUs: z.boolean().describe('Proposed or declared by the alliance whose list this is.'),
    createdAt: z.iso.datetime(),
    endableAt: z.iso
      .datetime()
      .describe('A war can be ended from this time on; for other kinds the creation time.'),
    warScore: z
      .object({ ours: WarSideSchema, theirs: WarSideSchema })
      .nullable()
      .describe(
        "Active wars: what each side did to the other's current members since the declaration."
      ),
  })
  .meta({
    id: 'AllianceRelation',
    description:
      'Diplomacy between two alliances. Proposals are visible to the two alliances only.',
  });
export type AllianceRelation = z.infer<typeof AllianceRelationSchema>;
