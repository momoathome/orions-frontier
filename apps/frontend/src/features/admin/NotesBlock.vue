<script setup lang="ts">
import { shallowRef } from 'vue';
import { PLAYER_NOTE_MAX, type AdminPlayerNote } from '@orions-frontier/shared';
import { apiClient } from '../../shared/api/api-client.js';
import ActionOutcome from './ActionOutcome.vue';
import ActionWindow from './ActionWindow.vue';
import AdminBlock from './AdminBlock.vue';
import { formatDate, formatDateTime } from './format.js';
import { useAction } from './use-action.js';

const { playerId, playerName, notes } = defineProps<{
  playerId: string;
  playerName: string;
  /** Newest first. */
  notes: readonly AdminPlayerNote[];
}>();
const emit = defineEmits<{ changed: []; stale: [] }>();

type NoteAction = 'add' | 'delete';
/** The note the open window deletes. */
const target = shallowRef<AdminPlayerNote | null>(null);
const action = useAction<NoteAction>({
  initial: () => ({}),
  check: (key, { body }) => ({
    body: key === 'add' && !body.trim() ? 'Write a note' : undefined,
  }),
  send: (key, { body }) =>
    key === 'add'
      ? apiClient.post(`/admin/players/${playerId}/notes`, { body })
      : apiClient.delete(`/admin/players/${playerId}/notes/${target.value?.id}`),
  button: (key) => (key === 'add' ? 'Add note' : 'Delete note'),
  done: (key) => (key === 'add' ? 'Note added' : 'Note deleted'),
  changed: () => {
    emit('changed');
  },
  stale: () => {
    emit('stale');
  },
});
const { form, open, state, start } = action;
function startDelete(note: AdminPlayerNote) {
  target.value = note;
  start('delete');
}
</script>

<template>
  <AdminBlock
    title="Notes"
    note="Only admins see them. Each ends after a year or with the account."
  >
    <div class="flex flex-wrap items-center gap-2">
      <button
        type="button"
        class="ui-btn h-8 px-3 text-xs"
        :disabled="state.sending"
        @click="start('add')"
      >
        Add note
      </button>
      <ActionOutcome :outcome="state.outcome" />
    </div>
    <p v-if="notes.length === 0" class="text-ui-muted">No notes.</p>
    <ul v-else aria-label="Notes">
      <li
        v-for="note in notes"
        :key="note.id"
        class="flex items-start gap-4 border-t border-ui-line py-2"
      >
        <div class="min-w-0 flex-1">
          <p class="text-[13px] text-ui-muted">
            {{ formatDateTime(note.createdAt) }}, until {{ formatDate(note.endsAt) }}
          </p>
          <p class="max-w-[90ch] whitespace-pre-wrap wrap-anywhere">{{ note.body }}</p>
        </div>
        <button
          type="button"
          class="ui-btn h-8 shrink-0 px-3 text-xs"
          :disabled="state.sending"
          :aria-label="`Delete the note from ${formatDateTime(note.createdAt)}`"
          @click="startDelete(note)"
        >
          Delete
        </button>
      </li>
    </ul>
    <ActionWindow
      v-if="open"
      v-model:name="form.name"
      :action="action"
      :title="open === 'add' ? `Note about ${playerName}` : 'Delete note'"
      :button="open === 'add' ? 'Add note' : 'Delete note'"
      :explains="
        open === 'add'
          ? 'For what matters later, for example a warning. Write what happened, not what you think of the player: they can ask to read it.'
          : 'The note is gone at once. This cannot be undone.'
      "
      :danger="open === 'delete'"
    >
      <label v-if="open === 'add'" class="flex flex-col gap-1.5">
        <span class="text-[13px] text-ui-soft">Note</span>
        <textarea
          v-model="form.body"
          class="ui-input h-36 resize-none py-2.5"
          :maxlength="PLAYER_NOTE_MAX"
          :aria-invalid="state.fieldErrors.body !== undefined"
          aria-describedby="action-body-error"
          @input="action.clearError('body')"
        />
        <span id="action-body-error" class="text-[13px] text-ui-red empty:hidden" role="alert">{{
          state.fieldErrors.body
        }}</span>
      </label>
      <blockquote
        v-else
        class="max-h-40 overflow-y-auto border-l-2 border-ui-line-strong pl-3 whitespace-pre-wrap text-ui-soft wrap-anywhere"
      >
        {{ target?.body }}
      </blockquote>
    </ActionWindow>
  </AdminBlock>
</template>
