<script setup lang="ts">
import { computed } from 'vue';
import { signupBands, type SignupBand } from '@orions-frontier/shared';
import AdminBlock from './AdminBlock.vue';
import { middleHalf, rowLink, type ShownGroup } from './balancing.js';
import BarChart from './BarChart.vue';
import type { BarRow } from './chart.js';
import { formatCount, formatMedian } from './format.js';

const { group } = defineProps<{ group: ShownGroup }>();

const BAND_LABEL: Record<SignupBand, string> = {
  '0_1': '0–1 days',
  '2_3': '2–3 days',
  '4_7': '4–7 days',
  '8_14': '8–14 days',
  '15_30': '15–30 days',
  '31_up': '31 days or more',
};
const series = computed(() => [{ label: 'Influence', color: group.color }]);
const heads = computed(() => [
  'Middle half',
  'Research levels',
  'Stations',
  group.name,
  `${group.other.name}: Influence`,
  `${group.other.name}: Research levels`,
  `${group.other.name}: Stations`,
  group.other.name,
]);
const rows = computed(() =>
  signupBands.map((band): BarRow => {
    const { accounts, influence, researchLevels, stations } = group.figures.progress[band];
    const other = group.other.figures.progress[band];
    return {
      key: band,
      label: BAND_LABEL[band],
      ...rowLink(group, `signup_${band}`, accounts),
      values: [influence?.median ?? 0],
      cells: [formatMedian(influence?.median ?? null)],
      extras: [
        middleHalf(influence) || '–',
        formatMedian(researchLevels),
        formatMedian(stations),
        formatCount(accounts),
        formatMedian(other.influence?.median ?? null),
        formatMedian(other.researchLevels),
        formatMedian(other.stations),
        formatCount(other.accounts),
      ],
    };
  })
);
</script>

<template>
  <AdminBlock
    title="Progress"
    :note="`${group.counted}, by the UTC days since they signed up: ${formatCount(group.figures.accounts)}. Medians as of now; without a station Influence is 0.`"
  >
    <BarChart
      :rows="rows"
      :series="series"
      label-head="Signed up ago"
      :extra-heads="heads"
      long-labels
    />
  </AdminBlock>
</template>
