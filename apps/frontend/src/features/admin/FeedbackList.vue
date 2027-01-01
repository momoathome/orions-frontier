<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { FEEDBACK } from '@orions-frontier/game-config';
import type { AdminFeedbackEntry, AdminFeedbackPage, FeedbackState } from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client.js';
import ActionOutcome from './ActionOutcome.vue';
import ActionWindow from './ActionWindow.vue';
import { formatCount, formatDateTime } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import PagerBar from './PagerBar.vue';
import { playerPath } from './players-query.js';
import { useAction } from './use-action.js';

// Messages of all players in one state, or all of one player.
const { state, playerId, page, emptyText } = defineProps<{
  state?: FeedbackState;
  playerId?: string;
  /** From 1. */
  page: number;
  emptyText: string;
}>();
/** `replace`: the page in the address does not exist, so it should not stay in the history. */
const emit = defineEmits<{ page: [page: number, replace: boolean] }>();
const PAGE_SIZE = 25;

const feedback = useLoader(
  () => ({ state, playerId, page }),
  (shown) =>
    apiClient.get<AdminFeedbackPage>('/admin/feedback', {
      params: {
        state: shown.state,
        playerId: shown.playerId,
        limit: PAGE_SIZE,
        offset: (shown.page - 1) * PAGE_SIZE,
      },
    })
);
const total = computed(() => feedback.state.data?.total ?? 0);
const hasNext = computed(() => page * PAGE_SIZE < total.value);
const entries = computed(() =>
  (feedback.state.data?.entries ?? []).map((entry) => ({
    ...entry,
    to: entry.author.hasPage ? `${playerPath(entry.author.id)}/account` : null,
    sent: formatDateTime(entry.createdAt),
    done: entry.doneAt && formatDateTime(entry.doneAt),
    answered: entry.answeredAt && formatDateTime(entry.answeredAt),
  }))
);
// The last message of the last page was marked, or an old link names a page that is gone.
watch(
  () => feedback.state.data,
  (data) => {
    if (data && data.total > 0 && data.entries.length === 0) {
      emit('page', Math.ceil(data.total / PAGE_SIZE), true);
    }
  }
);

const list = useTemplateRef('list');
const busyId = ref<string | null>(null);
const failed = ref<{ id: string; message: string } | null>(null);
async function mark(id: string, done: boolean) {
  busyId.value = id;
  failed.value = null;
  try {
    await apiClient.put(`/admin/feedback/${id}`, { done });
    await feedback.reload();
  } catch (error) {
    failed.value = { id, message: apiErrorMessage(error, 'The server did not answer') };
  } finally {
    busyId.value = null;
  }
  // The clicked button was disabled or left with its message, which drops the focus.
  await nextTick();
  if (document.activeElement === document.body) {
    const button = list.value?.querySelector<HTMLElement>(`[data-entry="${id}"] button`);
    (button ?? list.value)?.focus({ preventScroll: true });
  }
}

/** The message the open window answers. */
const target = shallowRef<AdminFeedbackEntry | null>(null);
const action = useAction<'answer'>({
  initial: () => ({ body: target.value?.answer ?? '' }),
  check: (_, { body }) => ({
    body: !body.trim()
      ? 'Write an answer'
      : body.trim() === target.value?.answer
        ? 'This is the answer already'
        : undefined,
  }),
  send: (_, { body }) =>
    apiClient.put(`/admin/feedback/${target.value?.id}/answer`, { answer: body }),
  button: () => 'Send answer',
  done: () => `Answer sent to ${target.value?.author.name}`,
  changed: () => void feedback.reload(),
  stale: () => void feedback.refresh(),
});
const { form, open, state: sending, start } = action;
function startAnswer(entry: AdminFeedbackEntry) {
  target.value = entry;
  start('answer');
}
</script>

<template>
  <div
    ref="list"
    class="rounded-lg outline-offset-4 outline-ui-cyan focus-visible:outline-2"
    tabindex="-1"
    role="group"
    aria-label="Messages"
  >
    <ActionOutcome class="mb-3" :outcome="sending.outcome" />
    <LoadPanel :loader="feedback">
      <p v-if="total === 0" class="ui-card text-ui-muted">{{ emptyText }}</p>
      <div v-else class="flex flex-col gap-3">
        <p class="text-[13px] text-ui-muted">
          {{ formatCount(total) }} {{ total === 1 ? 'message' : 'messages' }}, newest first.
        </p>
        <article v-for="entry in entries" :key="entry.id" class="ui-card" :data-entry="entry.id">
          <header class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ui-muted">
            <router-link
              v-if="entry.to"
              :to="entry.to"
              class="text-sm font-semibold text-ui-cyan hover:underline"
            >
              {{ entry.author.name }}
            </router-link>
            <span v-else class="text-sm font-semibold text-ui-text">{{ entry.author.name }}</span>
            <span>{{ entry.sent }}</span>
            <span :class="{ 'text-ui-amber': entry.mayAskBack }">
              {{ entry.mayAskBack ? 'Questions by email allowed' : 'No questions by email' }}
            </span>
            <span v-if="entry.done"
              ><span class="text-ui-green">✓</span> Done {{ entry.done }}</span
            >
            <button
              type="button"
              class="ui-btn ml-auto h-8 px-3 text-xs"
              :disabled="sending.sending"
              @click="startAnswer(entry)"
            >
              {{ entry.answer ? 'Change answer' : 'Answer' }}
            </button>
            <button
              type="button"
              class="ui-btn h-8 px-3 text-xs"
              :disabled="busyId !== null"
              @click="mark(entry.id, !entry.done)"
            >
              {{ entry.done ? 'Reopen' : 'Mark as done' }}
            </button>
          </header>
          <p class="max-w-[90ch] whitespace-pre-wrap wrap-anywhere">{{ entry.body }}</p>
          <div
            v-if="entry.answer"
            class="flex flex-col gap-1 border-l-2 border-ui-line-strong pl-3"
          >
            <p class="text-[13px] text-ui-muted">
              Answered {{ entry.answered }}, {{ entry.answerSeen ? 'read' : 'not read yet' }}
            </p>
            <p class="max-w-[90ch] whitespace-pre-wrap wrap-anywhere">{{ entry.answer }}</p>
          </div>
          <p v-if="failed?.id === entry.id" class="ui-error" role="alert">
            Not changed: {{ failed.message }}
          </p>
        </article>
        <PagerBar
          :page="page"
          :has-next="hasNext"
          :busy="feedback.state.loading"
          @change="(next) => emit('page', next, false)"
        />
      </div>
    </LoadPanel>
    <ActionWindow
      v-if="open && target"
      v-model:name="form.name"
      :action="action"
      :title="`Answer ${target.author.name}`"
      button="Send answer"
      explains="The player reads the answer in the game, in the feedback window, and gets a hint at the account button. The message is then done."
      :hint="target.answer ? 'It replaces the answer before and is new to the player again.' : ''"
    >
      <blockquote
        class="max-h-40 overflow-y-auto border-l-2 border-ui-line-strong pl-3 whitespace-pre-wrap text-ui-soft wrap-anywhere"
      >
        {{ target.body }}
      </blockquote>
      <label class="flex flex-col gap-1.5">
        <span class="text-[13px] text-ui-soft">Your answer</span>
        <textarea
          v-model="form.body"
          class="ui-input h-48 resize-none py-2.5"
          :maxlength="FEEDBACK.BODY_MAX"
          :aria-invalid="sending.fieldErrors.body !== undefined"
          aria-describedby="action-body-error"
          @input="action.clearError('body')"
        />
        <span id="action-body-error" class="text-[13px] text-ui-red empty:hidden" role="alert">{{
          sending.fieldErrors.body
        }}</span>
      </label>
    </ActionWindow>
  </div>
</template>
