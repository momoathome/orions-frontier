import { reactive, shallowReactive, shallowRef } from 'vue';
import type { BotProfile, BotStrength } from '@orions-frontier/shared';
import { apiErrorMessage } from '../../shared/api/api-client.js';
import { mayBeStale, type FieldErrors } from './action-form.js';

/** What the window of an action asks for; each action uses only some of it. */
export interface ActionForm {
  name: string;
  tag: string;
  slotId: string;
  body: string;
  /** Local time, as a `datetime-local` field has it. */
  until: string;
  /** What a grant gives, by resource and ship; an emptied field is ''. */
  amounts: Record<string, number | ''>;
  /** How many bots to add; an emptied field is ''. */
  count: number | '';
  /** Of a bot; '' leaves it to the server. */
  strength: BotStrength | '';
  profile: BotProfile | '';
  place: 'near_players' | 'anywhere' | 'slot';
}

/**
 * One window at a time that asks for what an action needs and then sends it. `changed` loads the page again; `stale` does so while the window with the failure is still open.
 */
export function useAction<A extends string>(options: {
  /** What the fields start with; the others start empty. */
  initial: (action: A) => Partial<ActionForm>;
  check: (action: A, form: ActionForm) => FieldErrors;
  send: (action: A, form: ActionForm) => Promise<unknown>;
  button: (action: A) => string;
  done: (action: A) => string;
  changed: () => void;
  stale: () => void;
}) {
  const empty = (): ActionForm => ({
    name: '',
    tag: '',
    slotId: '',
    body: '',
    until: '',
    amounts: {},
    count: 1,
    strength: '',
    profile: '',
    place: 'near_players',
  });
  const form = reactive<ActionForm>(empty());
  const open = shallowRef<A | null>(null);
  const state = shallowReactive<{
    sending: boolean;
    error: string | null;
    fieldErrors: FieldErrors;
    /** Refused attempts since the window opened. */
    failures: number;
    /** How the last action ended, for when its window is closed. */
    outcome: { text: string; failed: boolean } | null;
  }>({ sending: false, error: null, fieldErrors: {}, failures: 0, outcome: null });
  /** Closing the window loads the page again, now with an error if that fails. */
  let reloadOnClose = false;

  function start(action: A) {
    Object.assign(form, empty(), options.initial(action));
    Object.assign(state, { error: null, fieldErrors: {}, failures: 0, outcome: null });
    open.value = action;
  }
  function close() {
    open.value = null;
    if (reloadOnClose) options.changed();
    reloadOnClose = false;
  }
  async function submit() {
    const action = open.value;
    if (!action || state.sending) return;
    state.error = null;
    state.fieldErrors = options.check(action, form);
    if (Object.values(state.fieldErrors).some((problem) => problem !== undefined)) return;
    state.sending = true;
    try {
      await options.send(action, form);
      reloadOnClose = true;
      close();
      state.outcome = { text: options.done(action), failed: false };
    } catch (cause) {
      const message = apiErrorMessage(cause, 'The server did not answer');
      const stale = mayBeStale(cause);
      if (open.value) {
        state.error = message;
        state.failures += 1;
        reloadOnClose ||= stale;
        if (stale) options.stale();
      } else {
        state.outcome = { text: `${options.button(action)}: ${message}`, failed: true };
        if (stale) options.changed();
      }
    } finally {
      state.sending = false;
    }
  }
  function clearError(field: keyof FieldErrors) {
    state.fieldErrors = { ...state.fieldErrors, [field]: undefined };
  }
  return { form, open, state, start, close, submit, clearError };
}
