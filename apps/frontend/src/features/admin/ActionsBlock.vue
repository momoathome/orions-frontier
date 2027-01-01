<script setup lang="ts">
import { computed } from 'vue';
import {
  USERNAME_MAX,
  type AdminAction,
  type AdminActionEntry,
  type UserStatus,
} from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import { checkAction } from './action-form.js';
import ActionLog from './ActionLog.vue';
import ActionOutcome from './ActionOutcome.vue';
import ActionWindow from './ActionWindow.vue';
import AdminBlock from './AdminBlock.vue';
import { useAction } from './use-action.js';

const { playerId, playerName, status, isAdmin, actions } = defineProps<{
  playerId: string;
  playerName: string;
  status: UserStatus;
  /** The admin's own account has only the log, of its stations and memberships. */
  isAdmin: boolean;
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
const available = computed((): AdminAction[] => {
  if (isAdmin) return [];
  return status === 'banned' ? ['unlock', 'rename'] : ['lock', 'password_link', 'rename'];
});

const action = useAction<AdminAction>({
  initial: () => ({ name: playerName }),
  check: (key, form) => checkAction(key, form, playerName),
  send: (key, { name }) =>
    apiClient.post(`/admin/players/${playerId}/actions`, {
      action: key,
      ...(key === 'rename' ? { name } : {}),
    }),
  button: (key) => TEXTS[key].button,
  done: (key) => TEXTS[key].done,
  changed: () => {
    emit('changed');
  },
  stale: () => {
    emit('stale');
  },
});
const { form, open, state, start } = action;
const text = computed(() => open.value && TEXTS[open.value]);
</script>

<template>
  <AdminBlock
    title="Actions"
    :note="
      isAdmin ? 'What was changed on its stations and memberships.' : 'Each goes into the log.'
    "
  >
    <div v-if="!isAdmin" class="flex flex-wrap items-center gap-2">
      <button
        v-for="key in available"
        :key="key"
        type="button"
        class="ui-btn h-8 px-3 text-xs"
        :class="{ 'ui-btn-danger': TEXTS[key].danger }"
        :disabled="state.sending"
        @click="start(key)"
      >
        {{ TEXTS[key].button }}
      </button>
      <ActionOutcome :outcome="state.outcome" />
    </div>

    <ActionLog :actions="actions" of="player" />

    <ActionWindow
      v-if="text"
      v-model:name="form.name"
      :action="action"
      :title="`${text.button}: ${playerName}`"
      :button="text.button"
      :explains="text.explains"
      :hint="text.hint"
      :danger="text.danger"
      :name-max="open === 'rename' ? USERNAME_MAX : 0"
    />
  </AdminBlock>
</template>
