import { reactive } from 'vue';
import { FEEDBACK } from '@orions-frontier/game-config';
import { ErrorCode } from '@orions-frontier/shared';
import { ApiError, apiClient, apiErrorMessage } from '../../shared/api/api-client.js';

// Lives outside the window, so closing it keeps the text; a logout loads the page anew and ends it.
const state = reactive<{
  body: string;
  mayAskBack: boolean;
  sending: boolean;
  /** The thanks are on screen. */
  sent: boolean;
  error: string | null;
}>({ body: '', mayAskBack: false, sending: false, sent: false, error: null });

async function send(): Promise<void> {
  if (state.sending) return;
  state.sending = true;
  state.error = null;
  try {
    await apiClient.post('/me/feedback', { body: state.body, mayAskBack: state.mayAskBack });
    Object.assign(state, { body: '', mayAskBack: false, sent: true });
  } catch (error) {
    state.error =
      error instanceof ApiError && error.code === ErrorCode.RATE_LIMITED
        ? `You can send ${FEEDBACK.PER_HOUR} messages an hour. Please try again later, your text stays here.`
        : `Not sent: ${apiErrorMessage(error, 'the server did not answer')}. Your text is still here.`;
  } finally {
    state.sending = false;
  }
}

export const useFeedbackStore = () => ({ state, send });
