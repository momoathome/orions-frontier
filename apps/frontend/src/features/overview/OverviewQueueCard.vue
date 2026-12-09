<script setup lang="ts">
import { computed } from 'vue';
import { formatClock, formatCountdown } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';
import { progressPercent, type QueueItem, type RunningItem } from '../../shared/lib/queue.js';
import OverviewCard from './OverviewCard.vue';

/** A slot queue in one card: every running job with its bar, the waiting ones as one line. */
const { title, slots, running, queue, link } = defineProps<{
  title: string;
  slots: number;
  running: RunningItem[];
  queue: QueueItem[];
  link: string;
}>();
const emit = defineEmits<{ open: [] }>();

const allDoneAt = computed(() => {
  const ends = queue.map((item) => item.endsAt);
  return ends.every((end) => end !== undefined) ? Math.max(...ends) : null;
});
</script>

<template>
  <OverviewCard :title="`${title} · ${running.length}/${slots}`" :link="link" @open="emit('open')">
    <p v-if="running.length === 0" class="text-[13px] text-ui-cyan">
      {{ slots === 1 ? 'Slot free' : 'All slots free' }}
    </p>
    <div v-for="item in running" :key="item.id" class="flex flex-col gap-1">
      <div class="flex items-baseline justify-between gap-3">
        <span class="truncate font-semibold text-ui-bright"
          >{{ item.name }} <span class="font-normal text-ui-muted">{{ item.tag }}</span></span
        >
        <span class="ui-num shrink-0 text-ui-amber">{{
          formatCountdown(item.endsAt, live.now)
        }}</span>
      </div>
      <div class="h-1 overflow-hidden rounded-full bg-ui-line">
        <div
          class="h-full rounded-full bg-ui-amber"
          :style="{ width: `${progressPercent(item.startedAt, item.endsAt, live.now)}%` }"
        />
      </div>
    </div>
    <p v-if="queue.length > 0" class="text-xs text-ui-muted">
      {{ queue.length }} waiting: {{ queue[0]?.name }} {{ queue[0]?.tag
      }}<template v-if="queue.length > 1">, …</template>
      <template v-if="allDoneAt"> · all done {{ formatClock(allDoneAt, live.now) }}</template>
    </p>
  </OverviewCard>
</template>
