import { count, eq, ne, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { users } from './schema/users.js';

// Sums for the admin panel. Both need `users` joined as the owner.

/** Everybody but bots: the admin plays too and counts as a player. */
export const isPlayer = ne(users.role, 'bot');
const isBot = eq(users.role, 'bot');

const sumOf = (amount: SQLWrapper, owner: SQL) =>
  sql`coalesce(sum(${amount}) filter (where ${owner}), 0)`.mapWith(Number);

/** The sum of `amount` split by owner; without an amount the number of rows. */
export const playersAndBots = (amount: SQLWrapper = sql`1`) => ({
  players: sumOf(amount, isPlayer),
  bots: sumOf(amount, isBot),
});

/** Whether any player and any bot is among the owners in a group. */
export const ownerFlags = () => ({
  byPlayer: sql<boolean>`coalesce(bool_or(${isPlayer}), false)`.as('by_player'),
  byBot: sql<boolean>`coalesce(bool_or(${isBot}), false)`.as('by_bot'),
});

const countWhere = (condition: SQL) => sql`count(*) filter (where ${condition})`.mapWith(Number);

/** Counts a subquery with `ownerFlags`; the four parts add up to the total. */
export const ownerShare = ({ byPlayer, byBot }: { byPlayer: SQLWrapper; byBot: SQLWrapper }) => ({
  total: count(),
  playersOnly: countWhere(sql`${byPlayer} and not ${byBot}`),
  botsOnly: countWhere(sql`${byBot} and not ${byPlayer}`),
  both: countWhere(sql`${byPlayer} and ${byBot}`),
  neither: countWhere(sql`not ${byPlayer} and not ${byBot}`),
});
