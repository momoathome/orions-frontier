<script setup lang="ts">
import { computed } from 'vue';
import { formatBuildTime, formatClock, formatCountdown } from '../lib/format';
import { live } from '../lib/live';
import { progressPercent, type QueueItem, type RunningItem } from '../lib/queue';
import { queueDockPrefs } from './queue-dock-prefs';
import ConfirmCancelButton from './ConfirmCancelButton.vue';

/**
 * What runs in the slots and what waits, pinned below a scrolling panel; research, construction
 * and the shipyard use the same dock.
 */
const { title, slots, running, queue, limit, busyId, error } = defineProps<{
  /** "Researching now", "Building now", … */
  title: string;
  slots: number;
  running: RunningItem[];
  queue: QueueItem[];
  limit?: number;
  /** Item being cancelled. */
  busyId: string | null;
  error?: string | null;
  /** Running items open their target when clicked. */
  selectable?: boolean;
}>();
const emit = defineEmits<{ cancel: [id: string]; remove: [id: string]; select: [id: string] }>();
defineSlots<{ empty?: () => unknown }>();

/** When the last job ends; null while a job has no estimate. */
const allDoneAt = computed(() => {
  const ends = queue.map((item) => item.endsAt);
  return ends.every((end) => end !== undefined) ? Math.max(...ends) : null;
});
</script>

<template>
  <section
    class="flex max-h-1/2 shrink-0 flex-col gap-3 overflow-hidden border-t border-ui-line-strong bg-ui-card px-[18px] py-3 text-sm low:gap-2 low:py-2 max-sm:max-h-[36dvh]"
    :aria-label="title"
  >
    <div class="flex shrink-0 flex-col gap-2.5 low:gap-1.5">
      <div class="flex items-baseline justify-between gap-3">
        <h4 class="ui-label" :class="{ 'text-ui-amber': running.length > 0 }">{{ title }}</h4>
        <span class="ui-num text-xs text-ui-muted"
          >{{ running.length }} / {{ slots }} {{ slots === 1 ? 'slot' : 'slots' }}</span
        >
      </div>
      <p v-if="running.length === 0" class="text-[13px] text-ui-soft">
        <slot name="empty">Nothing right now.</slot>
      </p>
      <div v-for="item in running" :key="item.id" class="flex flex-col gap-1.5">
        <div class="flex flex-wrap items-center gap-x-2.5">
          <component
            :is="selectable ? 'button' : 'div'"
            :type="selectable ? 'button' : undefined"
            class="group flex min-w-0 flex-1 flex-col text-left"
            @click="selectable && emit('select', item.id)"
          >
            <span
              class="text-sm font-semibold text-ui-bright"
              :class="{ 'group-hover:text-ui-cyan': selectable }"
              >{{ item.name }}
              <span class="ui-num font-normal whitespace-nowrap text-ui-muted">{{
                item.tag
              }}</span></span
            >
            <span class="text-xs text-ui-muted"
              >done at <span class="ui-num">{{ formatClock(item.endsAt, live.now) }}</span></span
            >
          </component>
          <span class="ui-num text-lg font-semibold text-ui-amber">{{
            formatCountdown(item.endsAt, live.now)
          }}</span>
          <ConfirmCancelButton :busy="busyId === item.id" @confirm="emit('cancel', item.id)" />
        </div>
        <div class="ui-bar">
          <div
            class="h-full rounded-full bg-ui-amber transition-[width] duration-1000 ease-linear"
            :style="{ width: `${progressPercent(item.startedAt, item.endsAt, live.now)}%` }"
          />
        </div>
      </div>
    </div>

    <div v-if="queue.length > 0" class="flex min-h-0 flex-col gap-1.5">
      <!-- Folded by default: a long queue would leave no room for the panel above. -->
      <button
        type="button"
        class="group flex shrink-0 items-center gap-2 py-0.5 text-left"
        :aria-expanded="queueDockPrefs.open"
        @click="queueDockPrefs.open = !queueDockPrefs.open"
      >
        <span class="ui-label shrink-0 group-hover:text-ui-bright"
          >Queue
          <span class="ui-num tracking-normal text-ui-dim normal-case"
            >{{ queue.length }}<template v-if="limit"> / {{ limit }}</template></span
          ></span
        >
        <span class="min-w-0 flex-1 truncate text-xs text-ui-muted">
          <template v-if="!queueDockPrefs.open && queue[0]"
            >next {{ queue[0].name }} <span class="ui-num">{{ queue[0].tag }}</span></template
          >
        </span>
        <span v-if="allDoneAt !== null" class="shrink-0 text-xs text-ui-muted"
          >all done <span class="ui-num">~{{ formatClock(allDoneAt, live.now) }}</span></span
        >
        <svg
          class="size-4 shrink-0 text-ui-muted transition-transform group-hover:text-ui-bright"
          :class="{ 'rotate-180': !queueDockPrefs.open }"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <path d="M4 6l4 4 4-4" />
        </svg>
      </button>
      <!-- Only the queue scrolls, so what runs now stays in view. -->
      <ol v-if="queueDockPrefs.open" class="flex min-h-0 flex-col gap-1 overflow-y-auto">
        <li
          v-for="(item, index) in queue"
          :key="item.id"
          class="flex flex-wrap items-center gap-x-2.5 rounded-md border border-ui-line bg-ui-panel px-2.5 py-0.5 text-[13px]"
        >
          <span class="ui-num text-xs text-ui-dim">{{ index + 1 }}</span>
          <span class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 text-ui-text">
            <span
              >{{ item.name }}
              <span class="ui-num whitespace-nowrap text-ui-muted">{{ item.tag }}</span></span
            >
            <span v-if="item.note" class="text-xs text-ui-amber">{{ item.note }}</span>
            <span v-else-if="item.durationSeconds !== undefined" class="text-xs text-ui-muted"
              >takes <span class="ui-num">{{ formatBuildTime(item.durationSeconds) }}</span></span
            >
          </span>
          <span v-if="item.endsAt !== undefined" class="ui-num text-sm text-ui-text"
            >~{{ formatClock(item.endsAt, live.now) }}</span
          >
          <ConfirmCancelButton :busy="busyId === item.id" @confirm="emit('remove', item.id)" />
        </li>
      </ol>
    </div>
    <p v-if="error" class="ui-error shrink-0">{{ error }}</p>
  </section>
</template>
