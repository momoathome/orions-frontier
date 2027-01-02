import {
  AppError,
  ErrorCode,
  type AdminAnnouncement,
  type Announcement,
  type AnnouncementRequest,
} from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { publishToEveryone } from '../../lib/realtime.js';
import {
  deleteAnnouncement,
  insertAnnouncement,
  listAnnouncements,
  listAnnouncementsFor,
  updateAnnouncement,
} from './repositories/announcements.js';

const PLAYER_LIMIT = 20;
// known-limit: older ones cannot be edited in the panel; page the list once there are that many.
const ADMIN_LIMIT = 100;

/** The running notices and the newest news, as this player sees them. */
export async function getAnnouncements(userId: string, now = gameNow()): Promise<Announcement[]> {
  const rows = await listAnnouncementsFor(getDb(), userId, now, PLAYER_LIMIT);
  return rows.map(({ announcement: { createdAt, bannerUntil, ...rest }, signedUpAt }) => {
    // What changed before the signup is no news to a new player.
    const shown = bannerUntil > now && (rest.body === '' || createdAt > signedUpAt);
    return {
      ...rest,
      createdAt: createdAt.toISOString(),
      bannerUntil: shown ? bannerUntil.toISOString() : null,
    };
  });
}

/** All of them for the operator, newest first. */
export async function getAllAnnouncements(): Promise<AdminAnnouncement[]> {
  const rows = await listAnnouncements(getDb(), ADMIN_LIMIT);
  return rows.map(({ createdAt, bannerUntil, ...rest }) => ({
    ...rest,
    createdAt: createdAt.toISOString(),
    bannerUntil: bannerUntil.toISOString(),
  }));
}

const valuesOf = ({ title, body, bannerUntil }: AnnouncementRequest) => ({
  title,
  body,
  bannerUntil: new Date(bannerUntil),
});
const missing = () => new AppError(ErrorCode.NOT_FOUND, 'No such announcement');

export async function announce(request: AnnouncementRequest, now = gameNow()): Promise<void> {
  await insertAnnouncement(getDb(), { ...valuesOf(request), createdAt: now });
  publishToEveryone('announcements_changed', {});
}

export async function changeAnnouncement(id: string, request: AnnouncementRequest): Promise<void> {
  if (!(await updateAnnouncement(getDb(), id, valuesOf(request)))) throw missing();
  publishToEveryone('announcements_changed', {});
}

export async function withdrawAnnouncement(id: string): Promise<void> {
  if (!(await deleteAnnouncement(getDb(), id))) throw missing();
  publishToEveryone('announcements_changed', {});
}
