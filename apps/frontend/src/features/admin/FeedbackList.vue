<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import type { AdminFeedbackPage, FeedbackState } from '@orions-frontier/shared';
import { apiClient, apiErrorMessage } from '../../shared/api/api-client.js';
import { formatCount, formatDateTime } from './format.js';
import { useLoader } from './loader.js';
import LoadPanel from './LoadPanel.vue';
import PagerBar from './PagerBar.vue';
import { playerPath } from './players-query.js';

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
</script>

<template>
  <div
    ref="list"
    class="rounded-lg outline-offset-4 outline-ui-cyan focus-visible:outline-2"
    tabindex="-1"
    role="group"
    aria-label="Messages"
  >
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
              {{ entry.mayAskBack ? 'May be asked back' : 'No questions back' }}
            </span>
            <span v-if="entry.done"
              ><span class="text-ui-green">✓</span> Done {{ entry.done }}</span
            >
            <button
              type="button"
              class="ui-btn ml-auto h-8 px-3 text-xs"
              :disabled="busyId !== null"
              @click="mark(entry.id, !entry.done)"
            >
              {{ entry.done ? 'Reopen' : 'Mark as done' }}
            </button>
          </header>
          <p class="max-w-[90ch] whitespace-pre-wrap wrap-anywhere">{{ entry.body }}</p>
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
  </div>
</template>
