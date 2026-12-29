<script setup lang="ts">
import { computed } from 'vue';
import { resourceKeys } from '@orions-frontier/shared';
import { resourceName } from '../../shared/lib/resources.js';
import AdminBlock from './AdminBlock.vue';
import { middleHalf, rowLink, type ShownGroup } from './balancing.js';
import BarChart from './BarChart.vue';
import type { BarRow } from './chart.js';
import { formatCount, formatMedian, formatPercent, formatShare } from './format.js';

const { group } = defineProps<{ group: ShownGroup }>();

const accounts = computed(() => group.figures.economy.accounts);
const series = computed(() => [{ label: 'Storage filled', color: group.color }]);
const heads = computed(() => [
  'Middle half',
  'Held',
  'Mined per day',
  `${group.name} with full storage`,
]);
const rows = computed(() =>
  resourceKeys.map((key): BarRow => {
    const { held, fill, minedPerDay, full } = group.figures.economy.resources[key];
    return {
      key,
      label: resourceName(key),
      ...rowLink(group, `storage_full_${key}`, full),
      values: [fill?.median ?? 0],
      cells: [fill ? formatPercent(fill.median) : '–'],
      extras: [
        middleHalf(fill, formatPercent) || '–',
        { text: formatMedian(held?.median ?? null), note: middleHalf(held) },
        { text: formatMedian(minedPerDay?.median ?? null), note: middleHalf(minedPerDay) },
        formatShare(full, accounts.value),
      ],
    };
  })
);
</script>

<template>
  <AdminBlock
    title="Economy"
    :note="`${group.counted} with an active station: ${formatCount(accounts)}. Medians, each with the range of the middle half of the accounts. Storage is as of now, mining is per day of the last ${group.days} days.${group.who === 'players' ? ' A resource opens the players whose storage of it is full.' : ''}`"
  >
    <p v-if="accounts === 0" class="text-ui-muted">Nobody to count here.</p>
    <BarChart
      v-else
      :rows="rows"
      :series="series"
      label-head="Resource"
      :extra-heads="heads"
      :full="1"
    />
  </AdminBlock>
</template>
