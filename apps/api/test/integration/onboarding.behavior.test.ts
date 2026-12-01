import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import { AppError, type OnboardingMissionKey } from '@orions-frontier/shared';
import { ONBOARDING_MISSIONS } from '@orions-frontier/game-config';
import { closeDb, getDb, initDb } from '../../src/lib/db/index.js';
import { createRealtimeExecutionContext } from '../../src/lib/game-execution-context.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { logbookEntries } from '../../src/lib/db/schema/logbook-entries.js';
import { stationBuildings } from '../../src/lib/db/schema/station-buildings.js';
import { stationResources } from '../../src/lib/db/schema/station-resources.js';
import { stationSpacecrafts } from '../../src/lib/db/schema/station-spacecrafts.js';
import { userOnboarding } from '../../src/lib/db/schema/user-onboarding.js';
import { claimOnboardingMission, getOnboarding } from '../../src/services/onboarding/onboarding.js';
import { claimDueOnboarding } from '../../src/tools/playtest/onboarding-claims.js';
import {
  createTestSector,
  createTestStation,
  createTestUser,
  deleteTestData,
  grantResearch,
  setTestResources,
} from '../helpers/fixtures.js';

const userIds: string[] = [];
let sectorId = '';

before(async () => {
  await runMigrations();
  await initDb();
  sectorId = (await createTestSector()).id;
});

after(async () => {
  await deleteTestData({ userIds, sectorIds: [sectorId] });
  await closeDb();
});

/** A player whose chain stands at `current`, with all earlier missions claimed. */
async function playerAt(current: OnboardingMissionKey, role: 'player' | 'bot' = 'player') {
  const user = await createTestUser({ role });
  userIds.push(user.id);
  const station = await createTestStation({ userId: user.id, sectorId });
  await setTestResources(station.id, 0);
  const earlier = ONBOARDING_MISSIONS.slice(
    0,
    ONBOARDING_MISSIONS.findIndex((mission) => mission.key === current)
  );
  if (earlier.length > 0) {
    await getDb()
      .insert(userOnboarding)
      .values(earlier.map((mission) => ({ userId: user.id, missionKey: mission.key })));
  }
  return { userId: user.id, stationId: station.id };
}

const setBuilding = (stationId: string, buildingKey: string, level: number) =>
  getDb()
    .update(stationBuildings)
    .set({ level })
    .where(
      and(eq(stationBuildings.stationId, stationId), eq(stationBuildings.buildingKey, buildingKey))
    );

const resourcesOf = async (stationId: string) =>
  Object.fromEntries(
    (
      await getDb().select().from(stationResources).where(eq(stationResources.stationId, stationId))
    ).map((row) => [row.resourceKey, row.amount])
  );

const reason = (error: unknown) =>
  error instanceof AppError && error.details && 'reason' in error.details
    ? String(error.details.reason)
    : null;

test('concurrent claims of one mission pay its reward exactly once', async () => {
  const { userId, stationId } = await playerAt('warehouse_2');
  await setBuilding(stationId, 'warehouse', 2);

  const results = await Promise.allSettled([
    claimOnboardingMission(userId, 'warehouse_2'),
    claimOnboardingMission(userId, 'warehouse_2'),
  ]);

  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  const failure = results.find((result) => result.status === 'rejected');
  assert.ok(['already_claimed', 'not_current'].includes(reason(failure?.reason) ?? ''));
  const reward = ONBOARDING_MISSIONS.find((m) => m.key === 'warehouse_2')?.reward.resources ?? [];
  const resources = await resourcesOf(stationId);
  for (const cost of reward) assert.equal(resources[cost.resourceKey], cost.amount);
  const rows = await getDb()
    .select()
    .from(userOnboarding)
    .where(and(eq(userOnboarding.userId, userId), eq(userOnboarding.missionKey, 'warehouse_2')));
  assert.equal(rows.length, 1);
  assert.equal((await getOnboarding(userId))?.current, 'spread_miners');
});

test('only the current, completed mission can be claimed, and only by players', async () => {
  const { userId, stationId } = await playerAt('warehouse_2');
  await assert.rejects(claimOnboardingMission(userId, 'warehouse_2'), (error) => {
    return reason(error) === 'not_done';
  });
  await setBuilding(stationId, 'shipyard', 2);
  await assert.rejects(claimOnboardingMission(userId, 'shipyard_2'), (error) => {
    return reason(error) === 'not_current';
  });

  const bot = await playerAt('warehouse_2', 'bot');
  await setBuilding(bot.stationId, 'warehouse', 2);
  await assert.rejects(claimOnboardingMission(bot.userId, 'warehouse_2'), AppError);
  assert.equal(await getOnboarding(bot.userId), null);
});

test('a full warehouse rejects the claim instead of capping the reward', async () => {
  const { userId, stationId } = await playerAt('warehouse_2');
  await setBuilding(stationId, 'warehouse', 2);
  await setTestResources(stationId, 1_000_000_000);

  await assert.rejects(claimOnboardingMission(userId, 'warehouse_2'), (error) => {
    return reason(error) === 'storage_full';
  });
  assert.equal((await getOnboarding(userId))?.current, 'warehouse_2');
});

test('finishing chapter 1 writes one logbook entry', async () => {
  const { userId, stationId } = await playerAt('first_defense');
  await grantResearch(userId, { weapons: 1 });
  await getDb()
    .insert(stationSpacecrafts)
    .values({ stationId, spacecraftKey: 'merlin', amount: 1 })
    .onConflictDoUpdate({
      target: [stationSpacecrafts.stationId, stationSpacecrafts.spacecraftKey],
      set: { amount: 1 },
    });

  const state = await claimOnboardingMission(userId, 'first_defense');

  assert.equal(state?.current, null);
  const entries = await getDb()
    .select()
    .from(logbookEntries)
    .where(eq(logbookEntries.userId, userId));
  assert.deepEqual(
    entries.map((entry) => entry.type),
    ['onboarding_chapter_completed']
  );
});

test('a finished chain no longer reads the game state', async () => {
  const { userId } = await playerAt('first_defense');
  await getDb().insert(userOnboarding).values({ userId, missionKey: 'first_defense' });

  // A fresh station meets none of the conditions, yet every claimed mission stays done.
  const state = await getOnboarding(userId);
  assert.equal(state?.current, null);
  assert.ok(state.missions.every((mission) => mission.claimed && mission.done));
});

test('the playtest claims done missions for synthetic players and leaves bots alone', async () => {
  const player = await playerAt('warehouse_2');
  const bot = await playerAt('warehouse_2', 'bot');
  await setBuilding(player.stationId, 'warehouse', 2);
  await setBuilding(bot.stationId, 'warehouse', 2);
  const member = (alias: string, userId: string, kind: 'synthetic_player' | 'resident_bot') => ({
    alias,
    userId,
    initialStationId: '',
    profile: 'industrialist' as const,
    joinedAt: new Date(),
    populationKind: kind,
  });

  await claimDueOnboarding(
    [member('p', player.userId, 'synthetic_player'), member('b', bot.userId, 'resident_bot')],
    new Set(),
    createRealtimeExecutionContext()
  );

  assert.equal((await getOnboarding(player.userId))?.current, 'spread_miners');
  const botClaims = await getDb()
    .select()
    .from(userOnboarding)
    .where(eq(userOnboarding.userId, bot.userId));
  assert.equal(botClaims.length, 2, 'only the two seeded earlier claims');
});
