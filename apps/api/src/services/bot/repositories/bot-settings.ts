import { and, eq, isNull, lte, sql } from 'drizzle-orm';
import { required } from '@orions-frontier/shared';
import type { QueryDb } from '../../../lib/db/index.js';
import { botSettings } from '../../../lib/db/schema/bot-settings.js';

export type BotSettingsRow = typeof botSettings.$inferSelect;

export async function findBotSettings(db: QueryDb): Promise<BotSettingsRow> {
  const [row] = await db.select().from(botSettings);
  return required(row, 'bot settings');
}

/** Sets the time of the next arrival if there is none yet. */
export async function scheduleFirstArrival(db: QueryDb, nextArrivalAt: Date) {
  await db.update(botSettings).set({ nextArrivalAt }).where(isNull(botSettings.nextArrivalAt));
}

/** Claims a due arrival and moves the time on; undefined if another tick was first. */
export async function claimBotArrival(db: QueryDb, now: Date, nextArrivalAt: Date) {
  const [claimed] = await db
    .update(botSettings)
    .set({ nextArrivalAt, arrivals: sql`${botSettings.arrivals} + 1` })
    .where(and(eq(botSettings.enabled, true), lte(botSettings.nextArrivalAt, now)))
    .returning();
  return claimed;
}
