import { computed, reactive } from 'vue';
import type { Announcement } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { wsClient } from '../../shared/api/ws-client.js';
import { guarded, live } from '../../shared/lib/live.js';
import { useAuthStore } from '../auth/index.js';
import { bannerOf, closedKey } from './banner.js';

const auth = useAuthStore();
// known-limit: per browser, so another device shows a closed banner once more; move it to the
// server if players mind.
const storageKey = () => `announcements_closed:${auth.user?.id ?? ''}`;

const state = reactive<{ list: Announcement[]; loaded: boolean; closed: string[] }>({
  list: [],
  loaded: false,
  closed: [],
});

const banner = computed(() => bannerOf(state.list, state.closed, live.now));
const news = computed(() => state.list.filter((entry) => entry.body !== ''));

const refresh = () =>
  guarded(async () => {
    state.list = await apiClient.get<Announcement[]>('/me/announcements');
    state.loaded = true;
  });

function close(entries: readonly Announcement[]): void {
  // Only keys of what is still in the list, so the stored ones do not pile up.
  const current = state.list.map(closedKey);
  const closing = entries.map(closedKey);
  state.closed = current.filter((key) => closing.includes(key) || state.closed.includes(key));
  localStorage.setItem(storageKey(), state.closed.join('\n'));
}

/** Loads what the operator announced and keeps it current. */
function start(): () => void {
  Object.assign(state, {
    list: [],
    loaded: false,
    closed: localStorage.getItem(storageKey())?.split('\n') ?? [],
  });
  void refresh();
  const unsubscribers = [
    wsClient.on('announcements_changed', () => void refresh()),
    wsClient.onReconnected(() => void refresh()),
  ];
  return () => {
    for (const unsubscribe of unsubscribers) unsubscribe();
  };
}

const store = reactive({ state, banner, news, refresh, close, start });

export const useAnnouncementStore = () => store;
