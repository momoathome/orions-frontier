import type { RouteLocationResolved } from 'vue-router';
import type { VisitRequest } from '@orions-frontier/shared';
import { API_URL } from '../api/api-client.js';

const visitOf = ({ name, meta }: RouteLocationResolved): VisitRequest | null => {
  if (name === 'Register') return { page: 'register', lang: 'en' };
  return meta.page ? { page: meta.page.key, lang: meta.page.lang } : null;
};

/** Counts the page a visit starts on, if it is a public one. Call it once per page load. */
export function countVisit(firstPage: RouteLocationResolved, hasLogin: boolean): void {
  const visit = hasLogin ? null : visitOf(firstPage);
  if (!visit) return;
  // Not apiClient: no token, and a failure is nobody's concern.
  void fetch(`${API_URL}/visits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(visit),
    keepalive: true,
  }).catch(() => undefined);
}
