import type { OnboardingMissionKey } from '@orions-frontier/shared';
import { eq } from 'drizzle-orm';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { userOnboarding } from '../../../lib/db/schema/user-onboarding.js';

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
