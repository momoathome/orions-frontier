import type { ContractReward, ContractTarget } from '@orions-frontier/shared';
import { sql } from 'drizzle-orm';
import {
  bigint,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Offers of the Orion Relay and what became of them. Like the counters it has no foreign key to
 * `users`, because settlements write here while they hold station locks.
 */
export const userContracts = pgTable(
  'user_contracts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    contractDay: date('contract_day').notNull(),
    position: integer('position').notNull(),
    /** Target and reward stay as they were offered. */
    target: jsonb('target').$type<ContractTarget>().notNull(),
    reward: jsonb('reward').$type<ContractReward>().notNull(),
    /** Hours of the player's income, and what the reward is worth; for balancing. */
    effort: real('effort').notNull(),
    value: integer('value').notNull(),
    hours: integer('hours').notNull(),
    /** Units, levels or ships. */
    needed: bigint('needed', { mode: 'number' }).notNull(),
    progress: bigint('progress', { mode: 'number' }).notNull().default(0),
    acceptedAt: timestamp('accepted_at'),
    endsAt: timestamp('ends_at'),
    completedAt: timestamp('completed_at'),
    returnedAt: timestamp('returned_at'),
    collectedAt: timestamp('collected_at'),
  },
  (table) => [
    unique('user_contracts_day_position_unique').on(
      table.userId,
      table.contractDay,
      table.position
    ),
    index('user_contracts_running_idx')
      .on(table.userId, table.endsAt)
      .where(
        sql`${table.acceptedAt} is not null and ${table.completedAt} is null and ${table.returnedAt} is null`
      ),
  ]
);
