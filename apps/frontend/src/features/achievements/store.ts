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
  others: number;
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

let request = 0;
const refresh = () =>
  guarded(async () => {
    const current = ++request;
    const achievements = await apiClient.get<AchievementState>('/me/achievements');
    if (current === request) state.achievements = achievements;
  });

/** Starts with what the player has not been shown and remembers it as shown. */
function celebrate(): void {
  const unlocked = state.achievements?.unlocked ?? [];
  const next = nextCelebration(unlocked);
  if (!next) return;
  const unseen = unlocked.filter(({ seen }) => !seen);
  for (const unlock of unseen) unlock.seen = true;
  // An answer to an older load would bring them back as new.
  request += 1;
  state.celebration = next;
  // Fails offline: then the next visit shows it again.
  void apiClient
    .post('/me/achievements/seen', {
      unlocks: unseen.slice(0, 200).map(({ key, tier }) => ({ key, tier })),
    } satisfies AchievementsSeenRequest)
    .catch(() => undefined);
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
    for (const unsubscribe of unsubscribers) unsubscribe();
  };
}

const replay = (unlock: AchievementUnlock) => (state.celebration = { unlock, others: 0 });
const endCelebration = () => (state.celebration = null);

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
  endCelebration,
  setVolume,
});

export const useAchievementStore = () => achievementStore;
