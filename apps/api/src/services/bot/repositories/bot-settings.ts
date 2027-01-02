import { and, eq, isNull, lte, sql } from 'drizzle-orm';
import { required } from '@orions-frontier/shared';
import type { QueryDb, Tx } from '../../../lib/db/index.js';
import { botSettings } from '../../../lib/db/schema/bot-settings.js';

export type BotSettingsRow = typeof botSettings.$inferSelect;

export async function findBotSettings(db: QueryDb): Promise<BotSettingsRow> {
  const [row] = await db.select().from(botSettings);
  return required(row, 'bot settings');
}

export async function findBotSettingsForUpdate(tx: Tx): Promise<BotSettingsRow> {
  const [row] = await tx.select().from(botSettings).for('update');
  return required(row, 'bot settings');
}

export async function updateBotSettings(
  tx: Tx,
  values: Partial<Omit<typeof botSettings.$inferInsert, 'id' | 'arrivals'>>
) {
  await tx.update(botSettings).set(values);
}

/** The number of a bot that arrives now, outside the schedule. */
export async function claimArrivalNumber(db: QueryDb): Promise<number> {
  const [row] = await db
    .update(botSettings)
    .set({ arrivals: sql`${botSettings.arrivals} + 1` })
    .returning({ arrivals: botSettings.arrivals });
  return required(row, 'bot settings').arrivals;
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
