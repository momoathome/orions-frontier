import { computed, reactive } from 'vue';
import { FEEDBACK } from '@orions-frontier/game-config';
import { ErrorCode, type SentFeedback } from '@orions-frontier/shared';
import { ApiError, apiClient, apiErrorMessage } from '../../shared/api/api-client.js';
import { wsClient } from '../../shared/api/ws-client.js';
import { guarded } from '../../shared/lib/live.js';

// Lives outside the window, so closing it keeps the text; a logout loads the page anew and ends it.
const state = reactive<{
  body: string;
  mayAskBack: boolean;
  sending: boolean;
  /** The thanks are on screen. */
  sent: boolean;
  error: string | null;
  /** What the player wrote before, with the answers. */
  list: SentFeedback[];
}>({ body: '', mayAskBack: false, sending: false, sent: false, error: null, list: [] });

const unread = computed(() => state.list.filter((entry) => entry.isNew).length);

const refresh = () =>
  guarded(async () => {
    state.list = await apiClient.get<SentFeedback[]>('/me/feedback');
  });

async function send(): Promise<void> {
  if (state.sending) return;
  state.sending = true;
  state.error = null;
  try {
    await apiClient.post('/me/feedback', { body: state.body, mayAskBack: state.mayAskBack });
    Object.assign(state, { body: '', mayAskBack: false, sent: true });
    void refresh();
  } catch (error) {
    state.error =
      error instanceof ApiError && error.code === ErrorCode.RATE_LIMITED
        ? `You can send ${FEEDBACK.PER_HOUR} messages an hour. Please try again later, your text stays here.`
        : `Not sent: ${apiErrorMessage(error, 'the server did not answer')}. Your text is still here.`;
  } finally {
    state.sending = false;
  }
}

/** All answers in the list are on screen now. */
async function markSeen(): Promise<void> {
  const until = state.list
    .flatMap((entry) => (entry.isNew && entry.answeredAt ? [entry.answeredAt] : []))
    .sort()
    .at(-1);
  if (!until) return;
  state.list = state.list.map((entry) => ({ ...entry, isNew: false }));
  // If it fails, the next load shows them as new again.
  await guarded(() => apiClient.post('/me/feedback/seen', { until }));
}

/** Loads the messages and keeps the answers current. */
function start(): () => void {
  state.list = [];
  void refresh();
  const unsubscribers = [
    wsClient.on('feedback_answered', () => void refresh()),
    wsClient.onReconnected(() => void refresh()),
  ];
  return () => {
    for (const unsubscribe of unsubscribers) unsubscribe();
  };
}

const store = reactive({ state, unread, send, markSeen, start });

export const useFeedbackStore = () => store;
