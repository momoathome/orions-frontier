import { z } from 'zod';
import { BuildingKeySchema } from './building.js';
import { DefenseUpgradeKeySchema } from './defense.js';
import { ResearchKeySchema } from './research.js';
import { ResourceKeySchema, ResourceMapSchema } from './resource.js';

/** Daily contracts of the Orion Relay (docs/daily-contracts.md). */
const upgradesOf = <K extends z.ZodType>(key: K) => ({
  stationId: z.string(),
  toLevel: z.number().describe('The common level of all `upgrades`.'),
  upgrades: z.array(z.object({ key, fromLevel: z.number() })),
});

export const ContractTargetSchema = z
  .discriminatedUnion('kind', [
    z.object({
      kind: z.literal('mining'),
      resourceKey: ResourceKeySchema,
      amount: z.number(),
      atCurrentPace: z
        .number()
        .describe('What the pace at the time of the offer brings in the same time.'),
      share: z.number().describe('Part of the mining the resource makes up.'),
      targetShare: z.number().describe('The part it takes to fulfil the contract.'),
    }),
    z.object({ kind: z.literal('building'), ...upgradesOf(BuildingKeySchema) }),
    z.object({ kind: z.literal('defense'), ...upgradesOf(DefenseUpgradeKeySchema) }),
    z.object({
      kind: z.literal('research'),
      key: ResearchKeySchema,
      fromLevel: z.number(),
      toLevel: z.number(),
    }),
    z.object({
      kind: z.literal('shipyard'),
      stationId: z.string().describe('A station that can build them; any other counts too.'),
      spacecraftKey: z.string(),
      amount: z.number(),
    }),
  ])
  .meta({ id: 'ContractTarget' });
export type ContractTarget = z.infer<typeof ContractTargetSchema>;
export type ContractKind = ContractTarget['kind'];

export const ContractRewardSchema = z
  .object({
    kind: z.enum(['supplies', 'grant', 'ships']),
    resources: ResourceMapSchema,
    spacecraft: z.object({ key: z.string(), amount: z.number() }).nullable(),
    goal: z
      .object({
        kind: z.enum(['building', 'research']),
        key: z.string(),
        level: z.number(),
        covered: z.number(),
      })
      .nullable()
      .describe('With `grant` only: what the resources are meant for and the part they cover.'),
  })
  .meta({ id: 'ContractReward' });
export type ContractReward = z.infer<typeof ContractRewardSchema>;

export const ContractSchema = z
  .object({
    id: z.string(),
    today: z.boolean().describe('One of the offers of the running contract day.'),
    state: z
      .enum(['offered', 'running', 'fulfilled', 'collected', 'returned', 'expired', 'lost'])
      .describe('`lost`: its station was destroyed, so its place for the day is free again.'),
    blocker: z
      .enum(['daily_limit', 'same_target', 'already_done'])
      .nullable()
      .describe('Why an offer cannot be accepted now.'),
    target: ContractTargetSchema,
    station: z.string().nullable().describe('Name of the station an upgrade is asked for at.'),
    hours: z.number().describe('Time to fulfil it, from accepting.'),
    reward: ContractRewardSchema,
    progress: z.object({ current: z.number(), target: z.number() }),
    endsAt: z.iso.datetime().nullable().describe('Null while not accepted.'),
    collectUntil: z.iso.datetime().nullable().describe('Null while not accepted.'),
  })
  .meta({ id: 'Contract' });
export type Contract = z.infer<typeof ContractSchema>;

export const ContractBoardSchema = z
  .object({
    unlocked: z.boolean(),
    opensAt: z.iso
      .datetime()
      .nullable()
      .describe('While locked: when it opens at the latest; earlier with chapter 1 finished.'),
    nextOffersAt: z.iso.datetime(),
    accepted: z.number().describe('Places of this contract day in use.'),
    limit: z.number(),
    contracts: z
      .array(ContractSchema)
      .describe('The offers of today, then earlier ones that run or can be collected.'),
  })
  .meta({ id: 'ContractBoard' });
export type ContractBoard = z.infer<typeof ContractBoardSchema>;

export const CollectContractSchema = z
  .object({ stationId: z.uuid().describe('Own station that gets the reward.') })
  .meta({ id: 'CollectContract' });
