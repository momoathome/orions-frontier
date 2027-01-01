import { computed, reactive, watch } from 'vue';
import { ErrorResponseSchema, type Contract, type ContractBoard } from '@orions-frontier/shared';
import { ApiError, apiClient } from '../../shared/api/api-client.js';
import { wsClient } from '../../shared/api/ws-client.js';
import { debounced } from '../../shared/lib/debounce.js';
import { guarded, live } from '../../shared/lib/live.js';
import { useStationStore } from '../station/index.js';
import { errorText } from './relay-text.js';

const state = reactive<{
  board: ContractBoard | null;
  /** The contract an action runs for. */
  busy: string | null;
  error: { id: string; text: string } | null;
}>({ board: null, busy: null, error: null });

const station = useStationStore();
const contracts = computed(() => state.board?.contracts ?? []);
const running = computed(() => contracts.value.filter((c) => c.state === 'running'));
const fulfilled = computed(() => contracts.value.filter((c) => c.state === 'fulfilled'));

let request = 0;
const refresh = () =>
  guarded(async () => {
    const current = ++request;
    const board = await apiClient.get<ContractBoard>('/me/contracts');
    if (current === request) state.board = board;
  });
const reload = debounced(refresh, 500);

/** The next moment something changes by itself: new offers, the opening or a deadline. */
const nextChange = computed(() => {
  const { board } = state;
  if (!board) return Infinity;
  const times = [board.nextOffersAt, board.opensAt, ...running.value.map((c) => c.endsAt)];
  return Math.min(...times.flatMap((time) => (time ? [Date.parse(time)] : [])));
});

/** Loads the board and reloads it when work is settled that may count. */
function start(): () => void {
  void refresh();
  const stopWatch = watch(
    () => live.now > nextChange.value,
    (due) => {
      if (due) reload();
    }
  );
  const unsubscribers = [
    wsClient.on('transport_tick_completed', () => {
      if (running.value.length > 0) reload();
    }),
    wsClient.on('building_upgrade_completed', () => {
      reload();
    }),
    wsClient.on('defense_upgrade_completed', () => {
      reload();
    }),
    wsClient.on('spacecraft_build_completed', () => {
      reload();
    }),
    wsClient.on('research_completed', () => {
      reload();
    }),
    wsClient.onReconnected(() => void refresh()),
  ];
  return () => {
    stopWatch();
    reload.cancel();
    for (const unsubscribe of unsubscribers) unsubscribe();
  };
}

const reasonOf = (error: unknown): string => {
  const body = ErrorResponseSchema.safeParse(error instanceof ApiError ? error.data : null);
  const details = body.success ? body.data.error.details : undefined;
  return details && 'reason' in details ? details.reason : 'failed';
};

async function act(
  { id }: Contract,
  action: 'accept' | 'return' | 'collect',
  body?: { stationId: string }
): Promise<boolean> {
  state.busy = id;
  state.error = null;
  try {
    const board = await apiClient.post<ContractBoard>(`/me/contracts/${id}/${action}`, body);
    request += 1;
    state.board = board;
    return true;
  } catch (error) {
    state.error = { id, text: errorText(reasonOf(error)) };
    // The offer may have changed in the meantime.
    void refresh();
    return false;
  } finally {
    state.busy = null;
  }
}

const accept = (contract: Contract) => act(contract, 'accept');
const giveBack = (contract: Contract) => act(contract, 'return');

async function collect(contract: Contract, stationId: string): Promise<void> {
  // Resources are pushed to the station store, rewarded ships are not.
  if ((await act(contract, 'collect', { stationId })) && contract.reward.spacecraft) {
    await station.refreshStation(stationId);
  }
}

const contractStore = reactive({ state, running, fulfilled, start, accept, giveBack, collect });

export const useContractStore = () => contractStore;
