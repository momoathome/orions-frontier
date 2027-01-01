<script setup lang="ts">
import { computed, watch } from 'vue';
import UiModal from '../../shared/ui/UiModal.vue';
import { useAnnouncementStore } from './store.js';

const emit = defineEmits<{ close: [] }>();
const store = useAnnouncementStore();

// Whoever reads the news needs no banner for it.
watch(
  () => store.news,
  (news) => {
    store.close(news);
  },
  { immediate: true }
);
// An earlier load may have failed.
if (!store.state.loaded) void store.refresh();

const entries = computed(() =>
  store.news.map((entry) => ({
    ...entry,
    date: new Date(entry.createdAt).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
  }))
);
</script>

<template>
  <UiModal title="News" size="md" @close="emit('close')">
    <p v-if="!store.state.loaded" class="text-ui-muted" role="status">Loading…</p>
    <p v-else-if="entries.length === 0" class="text-ui-muted">No news yet.</p>
    <div v-else class="flex flex-col gap-6 select-text">
      <article v-for="entry in entries" :key="entry.id" class="flex flex-col gap-1.5">
        <h3 class="text-[15px] font-semibold text-ui-bright wrap-anywhere">{{ entry.title }}</h3>
        <time class="text-xs text-ui-muted" :datetime="entry.createdAt">{{ entry.date }}</time>
        <p class="max-w-[75ch] leading-relaxed whitespace-pre-line wrap-anywhere">
          {{ entry.body }}
        </p>
      </article>
    </div>
  </UiModal>
</template>
