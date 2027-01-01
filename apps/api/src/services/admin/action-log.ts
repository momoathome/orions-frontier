import type { AdminActionEntry, AdminActionPage } from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { countAdminActions, listAdminActions, type ActionLogScope } from '../auth/index.js';

/** What admins did, newest first. */
export async function getActionLog(of: ActionLogScope): Promise<AdminActionEntry[]> {
  const rows = await listAdminActions(getDb(), of);
  return rows.map(({ previousX, previousY, ...entry }) => ({
    ...entry,
    previousPosition:
      previousX !== null && previousY !== null ? { x: previousX, y: previousY } : null,
    createdAt: entry.createdAt.toISOString(),
  }));
}

/** One page of everything, actions on stations of bots included. */
export async function getActionPage(page: {
  limit: number;
  offset: number;
}): Promise<AdminActionPage> {
  const [total, actions] = await Promise.all([countAdminActions(getDb()), getActionLog(page)]);
  return { total, actions };
}
