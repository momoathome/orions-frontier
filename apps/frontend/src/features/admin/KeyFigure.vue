<script setup lang="ts">
import { computed } from 'vue';
import type { RouteLocationRaw } from 'vue-router';
import type { Comparison } from '@orions-frontier/shared';

const {
  label,
  figure,
  before,
  to = null,
} = defineProps<{
  label: string;
  figure: Comparison;
  /** What the value is compared with, e.g. "in the 7 days before". */
  before: string;
  to?: RouteLocationRaw | null;
}>();

const change = computed(() => {
  if (figure.previous === null) return `Not counted ${before}`;
  const difference = figure.value - figure.previous;
  const sign = difference > 0 ? '▲ +' : difference < 0 ? '▼ −' : '= ±';
  return `${sign}${Math.abs(difference)} against ${figure.previous} ${before}`;
});
</script>

<template>
  <component
    :is="to ? 'router-link' : 'div'"
    :to="to ?? undefined"
    class="ui-card gap-1"
    :class="{ 'transition hover:border-ui-line-strong': to }"
  >
    <span class="flex justify-between text-[13px] text-ui-muted">
      {{ label }} <span v-if="to" aria-hidden="true">›</span>
    </span>
    <span class="ui-num text-2xl text-ui-bright">{{ figure.value }}</span>
    <span class="text-xs text-ui-muted">{{ change }}</span>
  </component>
</template>
