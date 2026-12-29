<script setup lang="ts">
import { computed, nextTick, reactive, ref, useTemplateRef } from 'vue';
import {
  ADMIN_REASON_MAX,
  ADMIN_REASON_MIN,
  USERNAME_MAX,
  USERNAME_MIN,
  type AdminAction,
  type AdminActionEntry,
  type UserStatus,
} from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client.js';
import UiModal from '../../shared/ui/UiModal.vue';
import { checkAction, mayBeStale, type FieldErrors } from './action-form.js';
import AdminBlock from './AdminBlock.vue';
import { formatDateTime } from './format.js';

const { playerId, playerName, status, actions } = defineProps<{
  playerId: string;
  playerName: string;
  status: UserStatus;
  /** Newest first. */
  actions: readonly AdminActionEntry[];
}>();
/** `stale`: the page may show an old state, but the window with the failure is still open. */
const emit = defineEmits<{ changed: []; stale: [] }>();

const NOT_TOLD =
  'The player is not told automatically: write to the email address on this tab yourself.';
const TEXTS: Record<
  AdminAction,
  { button: string; explains: string; hint?: string; done: string; danger?: boolean }
> = {
  lock: {
    button: 'Lock account',
    explains:
      'The player is logged out everywhere at once and can no longer log in. Their stations stay in the game: work under way goes on, and they can be attacked.',
    hint: NOT_TOLD,
    done: 'Account locked',
    danger: true,
  },
  unlock: {
    button: 'Unlock account',
    explains:
      'The player can log in again. Logins, API tokens and notifications from before the lock work again, unless they have expired.',
    done: 'Account unlocked',
  },
  password_link: {
    button: 'Send password link',
    explains:
      'The player gets the same mail as after “Forgot your password?”. Its link sets a new password once, within 30 minutes.',
    done: 'Password link sent',
  },
  rename: {
    button: 'Rename player',
    explains:
      'The new name appears everywhere at once. Old logbook entries of other players keep the old one.',
    hint: NOT_TOLD,
    done: 'Player renamed',
  },
};
const available = computed((): AdminAction[] =>
  status === 'banned' ? ['unlock', 'rename'] : ['lock', 'password_link', 'rename']
);

const form = reactive({ name: '', reason: '', password: '' });
const open = ref<AdminAction | null>(null);
const sending = ref(false);
const error = ref<string | null>(null);
const fieldErrors = ref<FieldErrors>({});
/** Closing the window loads the page again, now with an error if that fails. */
const reloadOnClose = ref(false);
/** How the last action ended, for when its window is closed. */
const outcome = ref<{ text: string; failed: boolean } | null>(null);
const nameField = useTemplateRef('nameField');
const reasonField = useTemplateRef('reasonField');
const passwordField = useTemplateRef('passwordField');
const result = useTemplateRef('result');
const text = computed(() => open.value && TEXTS[open.value]);

function start(action: AdminAction) {
  Object.assign(form, { name: playerName, reason: '', password: '' });
  error.value = null;
  fieldErrors.value = {};
  outcome.value = null;
  open.value = action;
}
function close() {
  form.password = '';
  open.value = null;
  if (reloadOnClose.value) emit('changed');
  reloadOnClose.value = false;
}

async function send() {
  const action = open.value;
  if (!action || sending.value) return;
  const { name, reason, password } = form;
  error.value = null;
  fieldErrors.value = checkAction(action, form, playerName);
  if (fieldErrors.value.name ?? fieldErrors.value.reason) {
    (fieldErrors.value.name ? nameField : reasonField).value?.focus();
    return;
  }
  sending.value = true;
  try {
    await apiClient.post(`/admin/players/${playerId}/actions`, {
      action,
      reason,
      password,
      ...(action === 'rename' ? { name } : {}),
    });
    reloadOnClose.value = true;
    close();
    outcome.value = { text: TEXTS[action].done, failed: false };
  } catch (cause) {
    form.password = '';
    const message = apiErrorMessage(cause, 'The server did not answer');
    const stale = mayBeStale(cause);
    if (open.value) {
      error.value = message;
      reloadOnClose.value ||= stale;
      if (stale) emit('stale');
    } else {
      outcome.value = { text: `${TEXTS[action].button}: ${message}`, failed: true };
      if (stale) emit('changed');
    }
  } finally {
    sending.value = false;
  }
  // The clicked button was disabled or is gone, which drops the focus.
  await nextTick();
  (passwordField.value ?? result.value)?.focus();
}

const ENTRY_LABEL: Record<AdminAction, string> = {
  lock: 'Locked',
  unlock: 'Unlocked',
  password_link: 'Password link',
  rename: 'Renamed',
};
const entries = computed(() =>
  actions.map((entry) => ({
    ...entry,
    label: ENTRY_LABEL[entry.action],
    time: formatDateTime(entry.createdAt),
  }))
);
</script>

<template>
  <AdminBlock title="Actions" note="Each needs a reason and your password, and goes into the log.">
    <div class="flex flex-wrap items-center gap-2">
      <button
        v-for="action in available"
        :key="action"
        type="button"
        class="ui-btn h-8 px-3 text-xs"
        :class="{ 'ui-btn-danger': TEXTS[action].danger }"
        :disabled="sending"
        @click="start(action)"
      >
        {{ TEXTS[action].button }}
      </button>
      <span
        ref="result"
        role="status"
        tabindex="-1"
        class="text-[13px] text-ui-green outline-none"
        >{{ outcome && !outcome.failed ? outcome.text : '' }}</span
      >
    </div>
    <p v-if="outcome?.failed" class="ui-error" role="alert">{{ outcome.text }}</p>

    <h3 class="text-xs text-ui-muted">Log, newest first</h3>
    <p v-if="entries.length === 0" class="text-ui-muted">No actions so far.</p>
    <table v-else class="w-full border-collapse text-left text-[13px]">
      <thead class="text-xs text-ui-muted">
        <tr>
          <th class="pb-1 pr-6 font-normal" scope="col">Time</th>
          <th class="pb-1 pr-6 font-normal" scope="col">Action</th>
          <th class="pb-1 pr-6 font-normal" scope="col">Reason</th>
          <th class="pb-1 font-normal" scope="col">Admin</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="entry in entries" :key="entry.id" class="border-t border-ui-line align-baseline">
          <td class="whitespace-nowrap py-1.5 pr-6 text-ui-soft">{{ entry.time }}</td>
          <td class="py-1.5 pr-6">
            <div class="w-48 wrap-anywhere">
              {{ entry.label }}
              <span v-if="entry.previousName" class="block text-ui-muted">
                was {{ entry.previousName }}
              </span>
            </div>
          </td>
          <td class="w-full whitespace-pre-wrap py-1.5 pr-6 wrap-anywhere">{{ entry.reason }}</td>
          <td class="py-1.5">
            <div class="w-32 wrap-anywhere">{{ entry.admin }}</div>
          </td>
        </tr>
      </tbody>
    </table>

    <UiModal v-if="open && text" :title="`${text.button}: ${playerName}`" @close="close">
      <form id="admin-action" class="flex flex-col gap-4" @submit.prevent="send">
        <p>{{ text.explains }}</p>
        <p v-if="text.hint" class="text-ui-soft">{{ text.hint }}</p>
        <label v-if="open === 'rename'" class="flex flex-col gap-1.5">
          <span class="text-[13px] text-ui-soft">New name</span>
          <input
            ref="nameField"
            v-model="form.name"
            type="text"
            class="ui-input"
            required
            :minlength="USERNAME_MIN"
            :maxlength="USERNAME_MAX"
            autocomplete="off"
            :aria-invalid="fieldErrors.name !== undefined"
            aria-describedby="action-name-error"
            @input="fieldErrors.name = undefined"
          />
          <span id="action-name-error" class="text-[13px] text-ui-red empty:hidden" role="alert">{{
            fieldErrors.name
          }}</span>
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="text-[13px] text-ui-soft">Reason, for the log</span>
          <textarea
            ref="reasonField"
            v-model="form.reason"
            class="ui-input h-24 resize-y py-2"
            required
            :minlength="ADMIN_REASON_MIN"
            :maxlength="ADMIN_REASON_MAX"
            :aria-invalid="fieldErrors.reason !== undefined"
            aria-describedby="action-reason-error"
            @input="fieldErrors.reason = undefined"
          />
          <span
            id="action-reason-error"
            class="text-[13px] text-ui-red empty:hidden"
            role="alert"
            >{{ fieldErrors.reason }}</span
          >
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="text-[13px] text-ui-soft">Your password</span>
          <input
            ref="passwordField"
            v-model="form.password"
            type="password"
            class="ui-input"
            required
            maxlength="128"
            autocomplete="current-password"
          />
        </label>
        <p v-if="error" class="ui-error" role="alert">{{ error }}</p>
      </form>
      <template #footer>
        <button type="button" class="ui-btn" @click="close">Cancel</button>
        <button
          type="submit"
          form="admin-action"
          class="ui-btn"
          :class="text.danger ? 'ui-btn-danger' : 'ui-btn-primary'"
          :disabled="sending"
        >
          {{ sending ? 'Sending…' : text.button }}
        </button>
      </template>
    </UiModal>
  </AdminBlock>
</template>
