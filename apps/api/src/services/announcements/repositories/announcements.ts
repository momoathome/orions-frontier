import { desc, eq, or, gt, ne } from 'drizzle-orm';
import type { QueryDb } from '../../../lib/db/index.js';
import { announcements } from '../../../lib/db/schema/announcements.js';
import { users } from '../../../lib/db/schema/users.js';

type Values = Pick<typeof announcements.$inferInsert, 'title' | 'body' | 'bannerUntil'>;

/** Newest first. */
export const listAnnouncements = (db: QueryDb, limit: number) =>
  db
    .select()
    .from(announcements)
    .orderBy(desc(announcements.createdAt), desc(announcements.id))
    .limit(limit);

/** Newest first, without the notices whose time is over; with the signup of the player. */
export const listAnnouncementsFor = (db: QueryDb, userId: string, now: Date, limit: number) =>
  db
    .select({ announcement: announcements, signedUpAt: users.createdAt })
    .from(announcements)
    .innerJoin(users, eq(users.id, userId))
    .where(or(ne(announcements.body, ''), gt(announcements.bannerUntil, now)))
    .orderBy(desc(announcements.createdAt), desc(announcements.id))
    .limit(limit);

export async function insertAnnouncement(db: QueryDb, values: Values & { createdAt: Date }) {
  await db.insert(announcements).values(values);
}

/** False if there is none. */
export async function updateAnnouncement(db: QueryDb, id: string, values: Values) {
  const rows = await db
    .update(announcements)
    .set(values)
    .where(eq(announcements.id, id))
    .returning({ id: announcements.id });
  return rows.length > 0;
}

/** False if there is none. */
export async function deleteAnnouncement(db: QueryDb, id: string) {
  const rows = await db
    .delete(announcements)
    .where(eq(announcements.id, id))
    .returning({ id: announcements.id });
  return rows.length > 0;
}
