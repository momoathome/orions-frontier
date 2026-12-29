import type { ClientErrorRequest } from '@orions-frontier/shared';
import { API_URL, ApiError } from '../api/api-client.js';

const MAX_PER_PAGE_LOAD = 10;
const reported = new Set<string>();

/**
 * Addresses keep their path only: queries and fragments may carry personal data or tokens. Ids go
 * too, the pages of the admin panel have the player's in their path.
 */
const clean = (text: string) =>
  text
    .replace(/(https?:\/\/[^\s?#)]+)[?#][^\s:)]*/g, '$1')
    .replace(/[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/gi, ':id');

/** Rejected requests and lost connections are normal operation, not faults in the program. */
const isExpected = (error: unknown) =>
  error instanceof ApiError ||
  (error instanceof DOMException && ['AbortError', 'TimeoutError'].includes(error.name)) ||
  (error instanceof TypeError && /fetch|NetworkError|Load failed/i.test(error.message));

/** The report to send, or null for expected errors, repeats and once the limit is reached. */
export function toReport(error: unknown, path: string, release: string): ClientErrorRequest | null {
  if (isExpected(error)) return null;
  const message = clean(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
  const stack = error instanceof Error ? clean(error.stack ?? '') : '';
  const key = message + stack;
  if (!message || reported.has(key) || reported.size >= MAX_PER_PAGE_LOAD) return null;
  reported.add(key);
  return {
    message: message.slice(0, 500),
    ...(stack ? { stack: stack.slice(0, 4_000) } : {}),
    path: clean(path).slice(0, 200),
    release: release.slice(0, 64),
  };
}

export function reportError(error: unknown): void {
  const report = toReport(
    error,
    window.location.pathname,
    import.meta.env.VITE_RELEASE || 'development'
  );
  if (!report) return;
  // Not apiClient: no token, and a failure to report must not cause another report.
  void fetch(`${API_URL}/client-errors`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report),
    keepalive: true,
  }).catch(() => undefined);
}

const RELOADED_AT = 'reloaded_for_new_version';

/** Reports every uncaught error, and reloads once when a deploy removed the files of an open tab. */
export function watchErrors(): void {
  window.addEventListener('error', (event) => {
    // Without an error object it is a foreign script or a harmless ResizeObserver notice.
    if (event.error) reportError(event.error);
  });
  window.addEventListener('unhandledrejection', (event) => {
    reportError(event.reason);
  });
  window.addEventListener('vite:preloadError', (event) => {
    // At most once a minute, so a file that is really missing cannot cause a loop.
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT) ?? 0) < 60_000) return;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    event.preventDefault();
    window.location.reload();
  });
}
