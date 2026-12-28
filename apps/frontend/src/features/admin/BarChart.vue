<script setup lang="ts">
import { computed } from 'vue';
import type { BarRow, BarSeries } from './chart.js';

// Horizontal stacked bars as a table: every value stands next to its bar, a row can be a link.
const {
  rows,
  series,
  labelHead,
  extraHead = '',
} = defineProps<{
  rows: readonly BarRow[];
  series: readonly BarSeries[];
  /** What a row is, e.g. "Mission". */
  labelHead: string;
  extraHead?: string;
}>();

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

// A single series needs no key: the head of its column names it.
const hasLegend = computed(() => series.length > 1);
const bars = computed(() => {
  const longest = Math.max(1, ...rows.map((row) => sum(row.values)));
  return rows.map((row) => ({
    ...row,
    segments: series.flatMap(({ label, color }, index) => {
      const value = row.values[index] ?? 0;
      if (value === 0) return [];
      const start = sum(row.values.slice(0, index));
      return [
        {
          label,
          color,
          x: `${(start / longest) * 100}%`,
          width: `${(value / longest) * 100}%`,
        },
      ];
    }),
    cells: row.values.map((value) => value.toLocaleString('en-US')),
  }));
});
</script>

<template>
  <table class="w-full border-collapse text-left text-[13px]">
    <thead class="text-xs text-ui-muted">
      <tr>
        <th class="pb-1 pr-3 font-normal" scope="col">{{ labelHead }}</th>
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
        <th v-if="extraHead" class="whitespace-nowrap pb-1 pl-3 text-right font-normal" scope="col">
          {{ extraHead }}
        </th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="row in bars" :key="row.key" class="border-t border-ui-line">
        <th class="py-1.5 pr-3 font-normal text-ui-text" scope="row">
          <router-link v-if="row.to" :to="row.to" class="hover:text-ui-cyan hover:underline">
            {{ row.label }}
          </router-link>
          <template v-else>{{ row.label }}</template>
          <span v-if="row.mark" class="block text-xs text-ui-orange">▼ {{ row.mark }}</span>
        </th>
        <td class="py-1.5" aria-hidden="true">
          <svg class="block h-3 w-full">
            <!-- The stroke in the card's color leaves a gap between neighbours. -->
            <rect
              v-for="segment in row.segments"
              :key="segment.label"
              :x="segment.x"
              :width="segment.width"
              height="12"
              rx="3"
              :fill="segment.color"
              class="stroke-ui-card stroke-2"
            />
          </svg>
        </td>
        <td
          v-for="(cell, index) in row.cells"
          :key="index"
          class="ui-num py-1.5 pl-3 text-right text-ui-bright"
        >
          {{ cell }}
        </td>
        <td v-if="extraHead" class="whitespace-nowrap py-1.5 pl-3 text-right text-ui-soft">
          {{ row.extra }}
        </td>
      </tr>
    </tbody>
  </table>
</template>
