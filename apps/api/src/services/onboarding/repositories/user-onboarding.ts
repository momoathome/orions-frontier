import type { OnboardingMissionKey } from '@orions-frontier/shared';
import { and, eq, max, ne, sql } from 'drizzle-orm';
import { isPlayer } from '../../../lib/db/by-owner.js';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { userOnboarding } from '../../../lib/db/schema/user-onboarding.js';
import { users } from '../../../lib/db/schema/users.js';

export async function listClaimedMissions(db: QueryDb, userId: string) {
  const rows = await db
    .select({ missionKey: userOnboarding.missionKey })
    .from(userOnboarding)
    .where(eq(userOnboarding.userId, userId));
  return new Set<OnboardingMissionKey>(rows.map((row) => row.missionKey));
}

/** False when the mission was already claimed. */
export async function insertClaim(
  tx: Tx,
  userId: string,
  missionKey: OnboardingMissionKey,
  claimedAt: Date,
  skipped: boolean
): Promise<boolean> {
  const rows = await tx
    .insert(userOnboarding)
    .values({ userId, missionKey, claimedAt, skipped })
    .onConflictDoNothing()
    .returning({ userId: userOnboarding.userId });
  return rows.length > 0;
}

export async function deleteClaimsOfUser(tx: Tx, userId: string) {
  await tx.delete(userOnboarding).where(eq(userOnboarding.userId, userId));
}

/** The claims of one player with their time; `skipped` is null where it was not recorded yet. */
export function listClaimsByUser(db: QueryDb, userId: string) {
  return db.select().from(userOnboarding).where(eq(userOnboarding.userId, userId));
}

const openPlayers = and(isPlayer, ne(users.status, 'inactive'));

/** Per player, or for one of them, the claimed missions and the time of the last claim. */
export function listClaimedMissionsPerPlayer(db: QueryDb, userId?: string) {
  return db
    .select({
      userId: userOnboarding.userId,
      claimed: sql<OnboardingMissionKey[]>`json_agg(${userOnboarding.missionKey})`,
      lastClaimAt: max(userOnboarding.claimedAt),
    })
    .from(userOnboarding)
    .innerJoin(users, eq(users.id, userOnboarding.userId))
    .where(and(openPlayers, userId ? eq(users.id, userId) : undefined))
    .groupBy(userOnboarding.userId);
}

const countWhere = (condition: ReturnType<typeof sql>) =>
  sql`count(*) filter (where ${condition})`.mapWith(Number);

/** Claims per mission of the open player accounts that signed up on these UTC days. */
export function countClaimsPerMission(db: QueryDb, signupsFrom: string, signupsTo: string) {
  return db
    .select({
      missionKey: userOnboarding.missionKey,
      done: countWhere(sql`not ${userOnboarding.skipped}`),
      skipped: countWhere(sql`${userOnboarding.skipped}`),
      unrecorded: countWhere(sql`${userOnboarding.skipped} is null`),
      medianSeconds:
        sql`percentile_cont(0.5) within group (order by extract(epoch from ${userOnboarding.claimedAt} - ${users.createdAt}))`.mapWith(
          Number
        ),
    })
    .from(userOnboarding)
    .innerJoin(users, eq(users.id, userOnboarding.userId))
    .where(and(openPlayers, sql`${users.createdAt}::date between ${signupsFrom} and ${signupsTo}`))
    .groupBy(userOnboarding.missionKey);
}
