import type {
  AchievementsSeenRequest,
  AchievementState,
  AchievementUnlock,
} from '@orions-frontier/shared';
import { computed, reactive } from 'vue';
import { apiClient } from '../../shared/api/api-client.js';
import { wsClient } from '../../shared/api/ws-client.js';
import { debounced } from '../../shared/lib/debounce.js';
import { guarded } from '../../shared/lib/live.js';
import { lineProgress, nextCelebration } from './progress.js';

const VOLUME_KEY = 'achievement_volume';
const CHECK_MS = 500;
/** So long nothing else may want attention before a celebration starts. */
const CLEAR_CHECKS = 2;

interface Celebration {
  unlock: AchievementUnlock;
  /** How many follow in this series. */
  others: number;
  /** Place in the series, from 1. */
  position: number;
}

const state = reactive<{
  achievements: AchievementState | null;
  celebration: Celebration | null;
  /** 0 to 1. */
  volume: number;
}>({
  achievements: null,
  celebration: null,
  volume: Number(localStorage.getItem(VOLUME_KEY) ?? 0.7),
});

const lines = computed(() => (state.achievements ? lineProgress(state.achievements) : []));

/** Shown on this page; an answer from before the server knew must not bring them back as new. */
const shown = new Set<string>();
const idOf = ({ key, tier }: AchievementUnlock) => `${key}:${tier}`;

let request = 0;
const refresh = () =>
  guarded(async () => {
    const current = ++request;
    const achievements = await apiClient.get<AchievementState>('/me/achievements');
    if (current !== request) return;
    for (const unlock of achievements.unlocked) if (shown.has(idOf(unlock))) unlock.seen = true;
    state.achievements = achievements;
  });

/** Remembers new unlocks as shown: all of them, or one line with its lower tiers. */
function markShown(key?: AchievementUnlock['key']): void {
  const unseen = (state.achievements?.unlocked ?? []).filter(
    (unlock) => !unlock.seen && (key === undefined || unlock.key === key)
  );
  if (unseen.length === 0) return;
  for (const unlock of unseen) {
    unlock.seen = true;
    shown.add(idOf(unlock));
  }
  // Fails offline: then the next visit shows it again.
  void apiClient
    .post('/me/achievements/seen', {
      unlocks: unseen.slice(0, 200).map(({ key, tier }) => ({ key, tier })),
    } satisfies AchievementsSeenRequest)
    .catch(() => undefined);
}

/** Shows the next new unlock. Each counts as shown only when it starts, so a reload loses none. */
function celebrate(position = 1): void {
  const next = nextCelebration(state.achievements?.unlocked ?? []);
  state.celebration = next && { ...next, position };
  if (next) markShown(next.unlock.key);
}

/** Loads the progress and celebrates new unlocks whenever `mayInterrupt` allows it. */
function start(mayInterrupt: () => boolean): () => void {
  void refresh();
  // One settlement can unlock several lines; load once for all of them.
  const reload = debounced(refresh, 300);
  let clear = 0;
  const timer = window.setInterval(() => {
    const free =
      state.celebration === null &&
      document.visibilityState === 'visible' &&
      document.querySelector('dialog:modal') === null &&
      mayInterrupt();
    clear = free ? clear + 1 : 0;
    if (clear >= CLEAR_CHECKS) celebrate();
  }, CHECK_MS);
  const unsubscribers = [
    wsClient.on('achievement_unlocked', reload),
    wsClient.onReconnected(() => void refresh()),
  ];
  return () => {
    window.clearInterval(timer);
    reload.cancel();
    state.celebration = null;
    shown.clear();
    for (const unsubscribe of unsubscribers) unsubscribe();
  };
}

const replay = (unlock: AchievementUnlock) =>
  (state.celebration = { unlock, others: 0, position: 1 });

/** Goes on with the series, or ends it after the last one. */
function advance(): void {
  const current = state.celebration;
  if (current && current.others > 0) celebrate(current.position + 1);
  else state.celebration = null;
}

/** Ends the series; what was left of it counts as shown. */
function skipAll(): void {
  if (state.celebration && state.celebration.others > 0) markShown();
  state.celebration = null;
}

function setVolume(volume: number): void {
  state.volume = volume;
  localStorage.setItem(VOLUME_KEY, String(volume));
}

const achievementStore = reactive({
  state,
  lines,
  refresh,
  start,
  replay,
  advance,
  skipAll,
  setVolume,
});

export const useAchievementStore = () => achievementStore;
