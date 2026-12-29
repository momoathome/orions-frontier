<script setup lang="ts">
import { computed } from 'vue';
import { barSegments, type BarRow, type BarSeries } from './chart.js';
import { formatCount } from './format.js';

// Horizontal stacked bars as a table: every value stands next to its bar, a row can be a link.
const {
  rows,
  series,
  labelHead,
  extraHeads = [],
  longLabels,
  full,
} = defineProps<{
  rows: readonly BarRow[];
  series: readonly BarSeries[];
  /** What a row is, e.g. "Mission". */
  labelHead: string;
  extraHeads?: readonly string[];
  /** Keeps room for the labels and lets the extra heads wrap instead. */
  longLabels?: boolean;
  /** What fills the width, e.g. 1 for shares; without it the longest row does. */
  full?: number;
}>();

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

// A single series needs no key: the head of its column names it.
const hasLegend = computed(() => series.length > 1);
const bars = computed(() => {
  const longest = full ?? Math.max(1, ...rows.map((row) => sum(row.values)));
  return rows.map((row) => ({
    ...row,
    segments: barSegments(row.values, longest).map(({ index, style }) => ({
      index,
      style,
      color: series[index]?.color,
    })),
    cells: row.cells ?? row.values.map(formatCount),
    extras: row.extras.map((extra) =>
      typeof extra === 'string' ? { text: extra, note: '' } : extra
    ),
  }));
});
</script>

<template>
  <table class="w-full border-collapse text-left text-[13px]">
    <thead class="text-xs text-ui-muted">
      <tr>
        <th class="pb-1 pr-3 font-normal" :class="{ 'min-w-44': longLabels }" scope="col">
          {{ labelHead }}
        </th>
        <th class="w-1/4 pb-1" aria-hidden="true"></th>
        <th
          v-for="item in series"
          :key="item.label"
          class="whitespace-nowrap pb-1 pl-3 text-right font-normal"
          scope="col"
        >
          <svg v-if="hasLegend" class="mr-1 inline-block size-2.5" aria-hidden="true">
            <rect width="10" height="10" rx="2" :fill="item.color" />
          </svg>
          {{ item.label }}
        </th>
        <th
          v-for="head in extraHeads"
          :key="head"
          class="pb-1 pl-3 text-right font-normal"
          :class="{ 'whitespace-nowrap': !longLabels }"
          scope="col"
        >
          {{ head }}
        </th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="row in bars" :key="row.key" class="border-t border-ui-line">
        <th class="py-1.5 pr-3 font-normal text-ui-text" scope="row">
          <router-link v-if="row.to" :to="row.to" class="hover:text-ui-cyan hover:underline">
            {{ row.label }}&nbsp;<span class="text-ui-muted" aria-hidden="true">›</span>
          </router-link>
          <template v-else>{{ row.label }}</template>
          <span v-if="row.mark" class="block text-xs text-ui-orange">▼ {{ row.mark }}</span>
        </th>
        <td class="py-1.5" aria-hidden="true">
          <svg class="block h-3 w-full">
            <rect
              v-for="segment in row.segments"
              :key="segment.index"
              :style="segment.style"
              height="12"
              rx="3"
              :fill="segment.color"
            />
          </svg>
        </td>
        <td
          v-for="(cell, index) in row.cells"
          :key="index"
          class="ui-num whitespace-nowrap py-1.5 pl-3 text-right text-ui-bright"
        >
          {{ cell }}
        </td>
        <td
          v-for="(extra, index) in row.extras"
          :key="index"
          class="whitespace-nowrap py-1.5 pl-3 text-right text-ui-soft"
        >
          {{ extra.text }}
          <span v-if="extra.note" class="block text-xs text-ui-muted">{{ extra.note }}</span>
        </td>
      </tr>
    </tbody>
  </table>
</template>
