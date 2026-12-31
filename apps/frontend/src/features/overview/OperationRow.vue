<script setup lang="ts">
import SituationIcon, { type SituationIconName } from './SituationIcon.vue';
import { formatClock, formatCountdown } from '../../shared/lib/format.js';
import { live } from '../../shared/lib/live.js';

/** One kind of work ships do away from the station; the slot holds its progress. */
const { icon, tone, title, detail, endsAt, endLabel } = defineProps<{
  icon: SituationIconName;
  tone: string;
  title: string;
  detail?: string;
  /** Null while nothing is on its way to an end. */
  endsAt: number | null;
  /** What happens at the end: "arrives", "next delivery". */
  endLabel: string;
}>();
defineSlots<{ default?: () => unknown }>();
</script>

<template>
  <li class="flex items-center gap-3">
    <span
      class="flex size-10 shrink-0 items-center justify-center rounded-lg border border-current/30 bg-current/10"
      :class="tone"
    >
      <SituationIcon :name="icon" class="size-5" />
    </span>
    <div class="flex min-w-0 flex-1 flex-col gap-1.5">
      <div class="flex items-center justify-between gap-3">
        <span class="min-w-0 leading-snug">
          <span class="block truncate font-semibold text-ui-bright">{{ title }}</span>
          <span v-if="detail" class="block truncate text-xs text-ui-muted">{{ detail }}</span>
        </span>
        <span v-if="endsAt !== null" class="shrink-0 text-right leading-snug">
          <span class="ui-num block text-base font-semibold text-ui-bright">{{
            formatCountdown(endsAt, live.now)
          }}</span>
          <span class="block text-xs text-ui-muted"
            >{{ endLabel }} <span class="ui-num">{{ formatClock(endsAt, live.now) }}</span></span
          >
        </span>
      </div>
      <slot />
    </div>
  </li>
</template>
