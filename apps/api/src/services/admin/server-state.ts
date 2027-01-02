import type { AdminErrorSource, AdminServer } from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { logger, onErrorLogged, type LoggedError } from '../../lib/logger.js';
import {
  addErrorCounts,
  deleteErrorCountsUntil,
  findLastBackup,
  listErrorCounts,
  sumErrorCounts,
} from './repositories/server-state.js';

// Real time throughout: the server does not run faster in a time-lapse.
const HOUR_MS = 60 * 60 * 1_000;
const STORE_EVERY_MS = 10_000;
const MESSAGE_MAX = 300;
/** Different errors between two stores; beyond it somebody is making them up. */
const MAX_WAITING = 200;
const SHOWN_KINDS = 50;
/** A tick runs every second; a deploy or a long catch-up takes some. */
const LATE_AFTER_MS = 60_000;

interface ErrorCount {
  hour: Date;
  source: AdminErrorSource;
  message: string;
  count: number;
  lastAt: Date;
}
/** Counted in memory first, so a flood of errors is no flood of writes. */
const waiting = new Map<string, ErrorCount>();

function add(entry: ErrorCount): void {
  const key = `${entry.hour.getTime()}:${entry.source}:${entry.message}`;
  const known = waiting.get(key);
  if (known) {
    known.count += entry.count;
    if (entry.lastAt > known.lastAt) known.lastAt = entry.lastAt;
  } else if (waiting.size < MAX_WAITING) waiting.set(key, entry);
}

export function countError({ source, message }: LoggedError, now = new Date()): void {
  add({
    hour: new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS),
    source,
    // PostgreSQL cannot store the null character.
    message: message.replaceAll('\0', '').trim().slice(0, MESSAGE_MAX) || 'Unknown error',
    count: 1,
    lastAt: now,
  });
}

/** Writes what was counted since the last time; it waits for the next time if that fails. */
export async function storeErrorCounts(): Promise<void> {
  const rows = [...waiting.values()];
  if (rows.length === 0) return;
  waiting.clear();
  try {
    await addErrorCounts(getDb(), rows);
  } catch (error) {
    rows.forEach(add);
    // No error, or it would count itself for as long as the database is away.
    logger.warn({ err: error }, 'Storing the error counts failed');
  }
}

/**
 * Counts every logged error from now on.
 * known-limit: what stops the process at its start is only in the log, and nobody is alerted.
 */
export function startErrorCounting(): () => Promise<void> {
  onErrorLogged(countError);
  const timer = setInterval(() => void storeErrorCounts(), STORE_EVERY_MS);
  return async () => {
    clearInterval(timer);
    onErrorLogged(null);
    await storeErrorCounts();
  };
}

const dayBefore = (now: Date) => new Date(now.getTime() - 24 * HOUR_MS);

/** The privacy page promises this limit. */
export const pruneErrorCounts = (now = new Date()): Promise<void> =>
  deleteErrorCountsUntil(getDb(), dayBefore(now));

/** The simulation is in the same layer, so the route brings its state. */
export async function getServerState(
  simulation: Pick<AdminServer['simulation'], 'lastTick' | 'waitingMs'>,
  now = new Date()
): Promise<AdminServer> {
  const db = getDb();
  const after = dayBefore(now);
  const [backup, newest, server, browser] = await Promise.all([
    findLastBackup(db),
    listErrorCounts(db, after, SHOWN_KINDS),
    sumErrorCounts(db, 'server', after),
    sumErrorCounts(db, 'browser', after),
  ]);
  const { lastTick, waitingMs } = simulation;
  const sinceTick = lastTick ? now.getTime() - Date.parse(lastTick.finishedAt) : Infinity;
  return {
    release: process.env['RELEASE'] || null,
    startedAt: new Date(now.getTime() - process.uptime() * 1_000).toISOString(),
    backup: backup
      ? { finishedAt: backup.finishedAt.toISOString(), sizeBytes: backup.sizeBytes }
      : null,
    simulation: {
      lastTick,
      waitingMs,
      onTime: sinceTick < LATE_AFTER_MS && waitingMs < LATE_AFTER_MS,
    },
    errors: {
      server: server.errors,
      browser: browser.errors,
      kinds: server.kinds + browser.kinds,
      newest: newest.map((entry) => ({ ...entry, lastAt: entry.lastAt.toISOString() })),
    },
  };
}
