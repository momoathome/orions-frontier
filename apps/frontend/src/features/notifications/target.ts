import { isOneOf, type NotificationTarget } from '@orions-frontier/shared';

const views = ['station', 'battle', 'research', 'messages'] as const;
/** The target in the address, when a click had to open a new tab. */
export function targetFromQuery(search: string): NotificationTarget | null {
  const query = new URLSearchParams(search);
  const view = query.get('view') ?? '';
  const id = query.get('id');
  return isOneOf(views, view) ? { view, ...(id ? { id } : {}) } : null;
}
