import { reactive, watch } from 'vue';
import {
  ErrorResponseSchema,
  type OnboardingMissionKey,
  type OnboardingState,
} from '@orions-frontier/shared';
import { ApiError, apiClient } from '../../shared/api/api-client.js';
import { wsClient } from '../../shared/api/ws-client.js';
import { debounced } from '../../shared/lib/debounce.js';
import { guarded } from '../../shared/lib/live.js';
import { useAllianceStore } from '../alliance/index.js';
import { useResearchStore } from '../research/index.js';
import { useStationStore } from '../station/index.js';

const state = reactive<{
  onboarding: OnboardingState | null;
  claiming: boolean;
  /** Why the last claim failed, e.g. `storage_full`; cleared on the next load. */
  claimError: string | null;
}>({ onboarding: null, claiming: false, claimError: null });

const station = useStationStore();
const research = useResearchStore();
const alliance = useAllianceStore();

let request = 0;
const refresh = () =>
  guarded(async () => {
    const current = ++request;
    const onboarding = await apiClient.get<OnboardingState | null>('/me/onboarding');
    if (current !== request) return;
    state.onboarding = onboarding;
    state.claimError = null;
  });
const reload = debounced(refresh, 500);
// Nothing changes after the last claim, so stop asking the server.
const scheduleRefresh = () => {
  if (state.onboarding?.current !== null) reload();
};

// What the mission conditions read; resource ticks alone leave it unchanged.
const progressSignature = () =>
  JSON.stringify([
    Object.values(station.state.details).map((detail) => [
      detail.assignments.map((a) => a.asteroidId),
      detail.buildings.map((b) => b.level),
      detail.fleet?.spacecrafts.map((s) => s.amount),
    ]),
    research.levels,
    research.running.length,
    alliance.state.mine?.alliance?.id,
  ]);

/** Loads the beginner missions and reloads when the state their conditions read changes. */
function start(): () => void {
  void refresh();
  const stopWatch = watch(progressSignature, () => {
    scheduleRefresh();
  });
  const unsubscribers = [
    // Deliveries land with the transport tick and change no station detail by themselves.
    wsClient.on('transport_tick_completed', scheduleRefresh),
    wsClient.onReconnected(() => void refresh()),
  ];
  return () => {
    stopWatch();
    reload.cancel();
    for (const unsubscribe of unsubscribers) unsubscribe();
  };
}

const reasonOf = (error: unknown) => {
  const body = ErrorResponseSchema.safeParse(error instanceof ApiError ? error.data : null);
  const details = body.success ? body.data.error.details : undefined;
  return details && 'reason' in details ? details.reason : 'failed';
};

/** The server pays the reward and pushes `resources_updated` to the station store. */
async function claim(missionKey: OnboardingMissionKey): Promise<boolean> {
  state.claiming = true;
  try {
    state.onboarding = await apiClient.post<OnboardingState | null>('/me/onboarding/claims', {
      missionKey,
    });
    state.claimError = null;
    return true;
  } catch (error) {
    state.claimError = reasonOf(error);
    return false;
  } finally {
    state.claiming = false;
  }
}

async function hide(): Promise<void> {
  await apiClient.post('/me/onboarding/hide');
  state.onboarding = null;
}

async function show(): Promise<void> {
  await apiClient.post('/me/onboarding/show');
  await refresh();
}

const onboardingStore = reactive({ state, start, claim, hide, show, scheduleRefresh });

export const useOnboardingStore = () => onboardingStore;
