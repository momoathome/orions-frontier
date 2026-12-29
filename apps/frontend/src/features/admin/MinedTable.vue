<script setup lang="ts">
import { computed } from 'vue';
import type { MinedObjects } from '@orions-frontier/shared';
import BarChart from './BarChart.vue';
import { BOTH_COLOR, BOTS_COLOR, NEUTRAL_COLOR, PLAYERS_COLOR, type BarRow } from './chart.js';
import { formatCount, formatPercent } from './format.js';

// Who works how many of each kind; every bar is the whole kind.
const { kinds, labelHead } = defineProps<{
  kinds: readonly { key: string; label: string; objects: MinedObjects }[];
  labelHead: string;
}>();

const SERIES = [
  { label: 'Players only', color: PLAYERS_COLOR },
  { label: 'Bots only', color: BOTS_COLOR },
  { label: 'Both', color: BOTH_COLOR },
  { label: 'Nobody', color: NEUTRAL_COLOR },
];
const EXTRA_HEADS = ['Total', 'Units left', 'Of the start'];
const rows = computed(() =>
  kinds.map(({ key, label, objects }): BarRow => {
    const { total, playersOnly, botsOnly, both, neither, unitsLeft, unitsAtStart } = objects;
    const parts = [playersOnly, botsOnly, both, neither];
    return {
      key,
      label,
      values: parts.map((part) => (total > 0 ? part / total : 0)),
      cells: parts.map(formatCount),
      extras: [
        formatCount(total),
        formatCount(unitsLeft),
        unitsAtStart > 0 ? formatPercent(unitsLeft / unitsAtStart) : '–',
      ],
    };
  })
);
</script>

<template>
  <BarChart
    :rows="rows"
    :series="SERIES"
    :label-head="labelHead"
    :extra-heads="EXTRA_HEADS"
    :full="1"
  />
</template>
