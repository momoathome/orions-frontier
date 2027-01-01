import type { Announcement } from '@orions-frontier/shared';

/** With the headline: a changed one shows the banner again. */
export const closedKey = ({ id, title }: Pick<Announcement, 'id' | 'title'>) => `${id}:${title}`;

/** The one banner to show now: notices before news, each newest first as in the list. */
export function bannerOf(
  announcements: readonly Announcement[],
  closed: readonly string[],
  now: number
): Announcement | null {
  const open = announcements.filter(
    (entry) =>
      entry.bannerUntil !== null &&
      Date.parse(entry.bannerUntil) > now &&
      !closed.includes(closedKey(entry))
  );
  return open.find((entry) => entry.body === '') ?? open[0] ?? null;
}
