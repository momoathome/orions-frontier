<script setup lang="ts">
import { computed, ref } from 'vue';
import { formatClock, formatCountdown } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';
import { progressPercent, type QueueItem, type RunningItem } from '../../shared/lib/queue.js';
import OverviewCard from './OverviewCard.vue';

/** A slot queue in one card: every running job with its bar, then the next waiting ones. */
const { title, slots, running, queue, link, idleAction } = defineProps<{
  title: string;
  slots: number;
  running: RunningItem[];
  queue: QueueItem[];
  link: string;
  /** What to do with a free slot: "build ships". */
  idleAction: string;
}>();
const emit = defineEmits<{ open: [] }>();

const SHOWN = 2;
const expanded = ref(false);
const visible = computed(() => (expanded.value ? queue : queue.slice(0, SHOWN)));
const headerLink = computed(() => {
  if (running.length > 0 || queue.length > 0) return link;
  return `${slots === 1 ? 'Slot' : 'All slots'} free, ${idleAction}`;
});

const allDoneAt = computed(() => {
  const ends = queue.map((item) => item.endsAt);
  return ends.every((end) => end !== undefined) ? Math.max(...ends) : null;
});
</script>

<template>
  <OverviewCard
    :title="`${title} · ${running.length}/${slots}`"
    :link="headerLink"
    @open="emit('open')"
  >
    <div v-for="item in running" :key="item.id" class="flex flex-col gap-1.5">
      <div class="flex items-baseline justify-between gap-3">
        <span class="truncate font-semibold text-ui-bright"
          >{{ item.name }} <span class="font-normal text-ui-muted">{{ item.tag }}</span></span
        >
        <span class="ui-num shrink-0 text-base font-semibold text-ui-amber">{{
          formatCountdown(item.endsAt, live.now)
        }}</span>
      </div>
      <div class="ui-bar">
        <div
          class="h-full rounded-full bg-ui-amber"
          :style="{ width: `${progressPercent(item.startedAt, item.endsAt, live.now)}%` }"
        />
      </div>
    </div>
    <template v-if="queue.length > 0">
      <ol class="border-t border-ui-line pt-1.5 text-[13px]">
        <li v-for="(item, index) in visible" :key="item.id" class="flex min-h-7 items-center gap-2">
          <span
            class="ui-num flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px]"
            :class="
              index === 0 ? 'border-ui-amber text-ui-amber' : 'border-ui-line-strong text-ui-muted'
            "
            >{{ index + 1 }}</span
          >
          <span
            class="min-w-0 flex-1 truncate"
            :class="index === 0 ? 'text-ui-text' : 'text-ui-soft'"
            >{{ item.name }} <span class="text-ui-muted">{{ item.tag }}</span></span
          >
          <span v-if="item.endsAt !== undefined" class="ui-num shrink-0 text-ui-text">{{
            formatClock(item.endsAt, live.now)
          }}</span>
        </li>
      </ol>
      <div
        v-if="queue.length > SHOWN"
        class="flex items-center justify-between gap-3 text-xs text-ui-muted"
      >
        <button
          type="button"
          class="text-ui-cyan hover:text-ui-bright"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
        >
          {{ expanded ? 'Show less' : `+${queue.length - SHOWN} more` }}
        </button>
        <span v-if="allDoneAt"
          >all done
          <span class="ui-num text-ui-text">{{ formatClock(allDoneAt, live.now) }}</span></span
        >
      </div>
    </template>
  </OverviewCard>
</template>
