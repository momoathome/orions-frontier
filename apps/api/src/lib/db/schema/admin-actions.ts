import type {
  AdminAction,
  AdminAllianceAction,
  AdminGrant,
  AdminStationAction,
} from '@orions-frontier/shared';
import { index, integer, jsonb, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { alliances } from './alliances.js';
import { stations } from './stations.js';
import { users } from './users.js';

/** What an admin did to an account, a station or an alliance; deleted with the account concerned. */
export const adminActions = pgTable(
  'admin_actions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => users.id),
    /** Empty when an alliance was renamed, which concerns no single account. */
    userId: uuid('user_id').references(() => users.id),
    action: varchar('action', { length: 16 })
      .$type<AdminAction | AdminStationAction | AdminAllianceAction>()
      .notNull(),
    /** Only of older account actions, which asked for one. */
    reason: varchar('reason', { length: 500 }),
    /** Only of a station action. */
    stationId: uuid('station_id').references(() => stations.id),
    /** Only of an alliance action, and only while the alliance exists. */
    allianceId: uuid('alliance_id').references(() => alliances.id, { onDelete: 'set null' }),
    /** Tag and name of that alliance right after the action. */
    alliance: varchar('alliance', { length: 40 }),
    /** Only of a rename. */
    previousName: varchar('previous_name', { length: 128 }),
    /** Only of a move. */
    previousX: integer('previous_x'),
    previousY: integer('previous_y'),
    /** Only of a grant. */
    granted: jsonb('granted').$type<AdminGrant>(),
    createdAt: timestamp('created_at').notNull(),
  },
  (table) => [index('admin_actions_user_id_idx').on(table.userId)]
);
