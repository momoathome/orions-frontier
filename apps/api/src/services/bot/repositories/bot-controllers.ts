import { and, asc, count, eq, inArray, isNull, lte, sql, type SQLWrapper } from 'drizzle-orm';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import {
  botControllers,
  type BotProfile,
  type BotStrength,
  type GoalType,
} from '../../../lib/db/schema/bot-controllers.js';
import { allianceMembers } from '../../../lib/db/schema/alliances.js';
import { stations } from '../../../lib/db/schema/stations.js';
import { users } from '../../../lib/db/schema/users.js';

export { goalTypes } from '../../../lib/db/schema/bot-controllers.js';

export type BotControllerRow = typeof botControllers.$inferSelect;
export type BotControllerUpdate = Partial<typeof botControllers.$inferInsert>;

/** Keeps an existing controller untouched. */
export async function insertBotControllerIfAbsent(
  db: QueryDb,
  values: typeof botControllers.$inferInsert
) {
  await db
    .insert(botControllers)
    .values(values)
    .onConflictDoNothing({ target: botControllers.userId });
}

export async function updateBotController(
  db: QueryDb,
  userId: string,
  values: BotControllerUpdate
) {
  await db.update(botControllers).set(values).where(eq(botControllers.userId, userId));
}

export async function findBotControllerForUpdate(tx: Tx, userId: string) {
  const [row] = await tx
    .select()
    .from(botControllers)
    .where(eq(botControllers.userId, userId))
    .for('update');
  return row;
}

export async function deleteBotController(db: QueryDb, userId: string) {
  await db.delete(botControllers).where(eq(botControllers.userId, userId));
}

/**
 * Due bots, longest-waiting first; without a limit, all of them. `lastDecisionAt` is when each
 * looked last.
 */
export function listDueBots(db: QueryDb, now: Date, limit?: number) {
  const query = db
    .select({
      userId: botControllers.userId,
      strength: botControllers.strength,
      lastDecisionAt: botControllers.updatedAt,
      joinedAt: users.createdAt,
    })
    .from(botControllers)
    .innerJoin(users, eq(users.id, botControllers.userId))
    .where(lte(botControllers.nextDecisionAt, now))
    .orderBy(asc(botControllers.nextDecisionAt), asc(botControllers.userId));
  return limit === undefined ? query : query.limit(limit);
}

/**
 * Every bot with a station: its strength, its home and its alliance. The players a playtest lets a
 * bot run are none of them.
 */
export function listBotCompany(db: QueryDb) {
  return db
    .selectDistinctOn([botControllers.userId], {
      userId: botControllers.userId,
      strength: botControllers.strength,
      joinedAt: users.createdAt,
      allianceLeftAt: users.allianceLeftAt,
      x: stations.x,
      y: stations.y,
      allianceId: allianceMembers.allianceId,
      founder: sql<boolean>`${allianceMembers.role} is not distinct from 'founder'`,
    })
    .from(botControllers)
    .innerJoin(users, eq(users.id, botControllers.userId))
    .innerJoin(stations, and(eq(stations.userId, users.id), isNull(stations.destroyedAt)))
    .leftJoin(allianceMembers, eq(allianceMembers.userId, users.id))
    .where(and(eq(users.role, 'bot'), eq(users.status, 'active')))
    .orderBy(botControllers.userId, asc(stations.createdAt), asc(stations.id));
}

/** Moves a due decision to `nextDecisionAt`; undefined if another tick claimed it first. */
export async function claimBotDecision(
  db: QueryDb,
  userId: string,
  now: Date,
  nextDecisionAt: Date
) {
  const [claimed] = await db
    .update(botControllers)
    .set({ nextDecisionAt, updatedAt: now })
    .where(and(eq(botControllers.userId, userId), lte(botControllers.nextDecisionAt, now)))
    .returning();
  return claimed;
}

/** The home station is the oldest standing one; its goal is in the controller's columns. */
const isHome = sql<boolean>`row_number() over (partition by ${stations.userId} order by ${stations.createdAt}, ${stations.id}) = 1`;

/** The active stations of open bots with their goal; every goal field is null without one. */
function botStations(db: QueryDb) {
  const slot = sql`${botControllers.stationGoals} -> ${stations.id}::text`;
  const goalOf = <T>(home: SQLWrapper, further: SQLWrapper) =>
    sql<T>`case when ${isHome} then ${home} else ${further} end`;
  const time = (home: SQLWrapper, key: string) =>
    goalOf<Date | null>(home, sql`(${slot} ->> ${key}::text)::timestamp`).mapWith(
      (value: string): Date | null => new Date(`${value}+0000`)
    );
  return db
    .select({
      userId: stations.userId,
      id: sql<string>`${stations.id}`.as('station_id'),
      name: stations.name,
      x: stations.x,
      y: stations.y,
      sectorId: stations.sectorId,
      home: isHome.as('home'),
      foundedAt: sql<Date>`${stations.createdAt}`.as('founded_at'),
      goalType: goalOf<GoalType | null>(
        botControllers.activeGoalType,
        sql`${slot} ->> 'goalType'`
      ).as('goal_type'),
      targetRef: goalOf<string | null>(
        botControllers.activeGoalTarget,
        sql`${slot} ->> 'targetRef'`
      ).as('target_ref'),
      startedAt: time(botControllers.goalStartedAt, 'goalStartedAt').as('started_at'),
      lastProgressAt: time(botControllers.lastProgressAt, 'lastProgressAt').as('progress_at'),
      blocked: goalOf<number>(
        botControllers.blockedCount,
        sql`coalesce((${slot} ->> 'blockedCount')::int, 0)`
      )
        .mapWith(Number)
        .as('blocked'),
    })
    .from(stations)
    .innerJoin(users, eq(users.id, stations.userId))
    .leftJoin(botControllers, eq(botControllers.userId, stations.userId))
    .where(and(eq(users.role, 'bot'), eq(users.status, 'active'), isNull(stations.destroyedAt)))
    .as('bot_stations');
}

/** Per bot, what the order of the list and the figures need. */
function botSummaries(db: QueryDb) {
  const own = botStations(db);
  return db
    .select({
      userId: own.userId,
      homeGoal: sql<GoalType | null>`max(${own.goalType}) filter (where ${own.home})`.as(
        'home_goal'
      ),
      blocked: sql`max(${own.blocked})`.as('most_blocked'),
      /** Of the station that waits longest; a goal without progress counts from its start. */
      waitingSince:
        sql`min(coalesce(${own.lastProgressAt}, ${own.startedAt})) filter (where ${own.goalType} is not null)`.as(
          'waiting_since'
        ),
    })
    .from(own)
    .groupBy(own.userId)
    .as('summaries');
}

/** Open bots per strength. */
export async function countBotsByStrength(db: QueryDb): Promise<Record<BotStrength, number>> {
  const rows = await db
    .select({ strength: botControllers.strength, bots: count() })
    .from(botControllers)
    .innerJoin(users, eq(users.id, botControllers.userId))
    .where(and(eq(users.role, 'bot'), eq(users.status, 'active')))
    .groupBy(botControllers.strength);
  return {
    weak: 0,
    even: 0,
    strong: 0,
    ...Object.fromEntries(rows.map((r) => [r.strength, r.bots])),
  };
}

/** Open bots per profile, strength and goal of the home station. */
export function countBotsByKind(db: QueryDb) {
  const summaries = botSummaries(db);
  return db
    .select({
      profile: botControllers.profile,
      strength: botControllers.strength,
      goal: summaries.homeGoal,
      bots: count(),
    })
    .from(users)
    .innerJoin(botControllers, eq(botControllers.userId, users.id))
    .leftJoin(summaries, eq(summaries.userId, users.id))
    .where(and(eq(users.role, 'bot'), eq(users.status, 'active')))
    .groupBy(botControllers.profile, botControllers.strength, summaries.homeGoal);
}

export interface BotFilter {
  profile?: BotProfile | undefined;
  strength?: BotStrength | undefined;
  /** Of the home station. */
  goal?: GoalType | 'none' | undefined;
}

/** Open bots: most blocked first, then the longest without progress. */
export function listBots(
  db: QueryDb,
  { profile, strength, goal }: BotFilter,
  page: { limit: number; offset: number }
) {
  const summaries = botSummaries(db);
  return db
    .select({
      id: users.id,
      name: users.username,
      profile: botControllers.profile,
      strength: botControllers.strength,
      lastAction: botControllers.lastAction,
      lastReason: botControllers.lastReason,
      decidedAt: botControllers.updatedAt,
    })
    .from(users)
    .innerJoin(botControllers, eq(botControllers.userId, users.id))
    .leftJoin(summaries, eq(summaries.userId, users.id))
    .where(
      and(
        eq(users.role, 'bot'),
        eq(users.status, 'active'),
        profile && eq(botControllers.profile, profile),
        strength && eq(botControllers.strength, strength),
        goal === 'none' ? isNull(summaries.homeGoal) : goal && eq(summaries.homeGoal, goal)
      )
    )
    .orderBy(
      sql`${summaries.blocked} desc nulls last`,
      sql`${summaries.waitingSince} asc nulls last`,
      asc(users.id)
    )
    .limit(page.limit)
    .offset(page.offset);
}

/** The home station first, then the oldest. */
export function listStationsOfBots(db: QueryDb, userIds: string[]) {
  const own = botStations(db);
  return db.select().from(own).where(inArray(own.userId, userIds)).orderBy(own.foundedAt, own.id);
}
