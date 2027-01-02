import type { AdminServer } from '@orions-frontier/shared';
import { formatCount } from './format.js';

/** A backup runs every night, so one day and some time to finish. */
const BACKUP_LATE_MS = 26 * 60 * 60 * 1_000;

/** Nobody backs up a server outside production. */
export const isBackupLate = ({ release, backup }: AdminServer, now = Date.now()): boolean =>
  release !== null && (!backup || now - Date.parse(backup.finishedAt) > BACKUP_LATE_MS);

/** What the operator should look at; empty if nothing. */
export function serverWarnings(server: AdminServer, now = Date.now()): string[] {
  const { simulation, errors, backup } = server;
  return [
    ...(simulation.onTime ? [] : ['The simulation is late: due work in the game is waiting']),
    ...(isBackupLate(server, now)
      ? [backup ? 'The last backup is more than a day old' : 'There is no backup yet']
      : []),
    ...(errors.server > 0
      ? [`Errors of the server in the last 24 hours: ${formatCount(errors.server)}`]
      : []),
  ];
}

/** "340 ms", "12 s", "5 min", "3 h", "2 days". */
export function formatDuration(ms: number): string {
  if (ms < 1_000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1_000;
  if (seconds < 120) return `${Math.round(seconds)} s`;
  if (seconds < 2 * 3_600) return `${Math.round(seconds / 60)} min`;
  const hours = seconds / 3_600;
  return hours < 48 ? `${Math.round(hours)} h` : `${Math.round(hours / 24)} days`;
}

export const formatMegabytes = (bytes: number): string =>
  `${(bytes / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })} MB`;
