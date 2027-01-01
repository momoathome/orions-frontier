import type { AdminActionEntry } from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { listAdminActions } from '../auth/index.js';

/** What admins did to an account or an alliance, newest first. */
export async function getActionLog(
  of: Parameters<typeof listAdminActions>[1]
): Promise<AdminActionEntry[]> {
  const rows = await listAdminActions(getDb(), of);
  return rows.map(({ previousX, previousY, ...entry }) => ({
    ...entry,
    previousPosition:
      previousX !== null && previousY !== null ? { x: previousX, y: previousY } : null,
    createdAt: entry.createdAt.toISOString(),
  }));
}
